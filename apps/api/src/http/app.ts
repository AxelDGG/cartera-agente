import express, { type ErrorRequestHandler, type Express, type RequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';
import helmet from 'helmet';
import { v5 as uuidv5, validate as isUuid } from 'uuid';
import {
  CATALOG_VERSION,
  CreateNarrationBodySchema,
  CreateReminderBodySchema,
  CreateVoicePhraseBodySchema,
  ListInvoicesQuerySchema,
  PostChatBodySchema,
  type Health,
  type Narration,
  type Reminder,
} from '@cartera/contracts';
import { NarrationError, type Narrate, type SpeakPhrase } from '../agent/narration.js';
import type { RunTurn } from '../agent/turn.js';
import type { Env } from '../config/env.js';
import type { Clock } from '../context.js';
import type { PortfolioRepository } from '../data/portfolio-repository.js';
import type { ReminderOutbox } from '../data/reminder-outbox.js';
import { buildReminderDraft } from '../domain/reminder.js';
import { pipeTurn } from './chat-stream.js';
import { HttpError, badParams, toHttpError } from './errors.js';
import { contextOf, originGuard, requestContext, withBody, withQuery } from './middleware.js';
import { createVoiceCompletions, createVoiceSession, realtimeCallEnabled } from './voice-agent.js';

export interface AppDeps {
  readonly env: Env;
  readonly clock: Clock;
  readonly repo: PortfolioRepository;
  readonly outbox: ReminderOutbox;
  readonly runTurn: RunTurn;
  readonly narrate: Narrate;
  readonly speakPhrase: SpeakPhrase;
  /** Una línea JSON por evento. Se inyecta para silenciarlo o inspeccionarlo en pruebas. */
  readonly log?: (entry: Record<string, unknown>) => void;
  /** Salida a la red hacia el proveedor de voz. Se inyecta en pruebas. */
  readonly fetch?: typeof globalThis.fetch;
}

/**
 * Ruta que el agente de voz usa como su modelo. Se acepta cualquier ruta debajo de esta base: el
 * proveedor le agrega su propio sufijo de Chat Completions a la URL configurada, y lo que importa
 * es el secreto, no la forma exacta de la ruta.
 */
const VOICE_LLM_PATH = /^\/api\/v1\/voice\/llm(?:\/.*)?$/;

const SERVICE_NAME = 'cartera-api';
const SERVICE_VERSION = '0.1.0';

/** Espacio de nombres fijo para derivar el id del recordatorio de su llave de idempotencia. */
const REMINDER_NAMESPACE = '6f1d1c0e-6d0b-4b7e-9f0a-2c1d5b7a9e31';

/**
 * Raíz de composición del servicio. Recibe sus dependencias, así las pruebas arman la app
 * sin red, sin puerto y con reloj fijo.
 */
export function createApp(deps: AppDeps): Express {
  const { env } = deps;
  const log = deps.log ?? ((entry) => console.log(JSON.stringify(entry)));

  const app = express();
  app.disable('x-powered-by');
  // Un salto de proxy delante (reescritura del cliente o URL de la función).
  app.set('trust proxy', 1);

  app.use(helmet());
  app.use(requestContext(deps.clock));
  app.use(originGuard(env.ALLOWED_ORIGINS));
  const voiceAgent = {
    env,
    narrate: deps.narrate,
    log,
    ...(deps.fetch ? { fetch: deps.fetch } : {}),
  };
  // Antes del lector general de JSON: el agente de voz manda el historial de la llamada, que
  // crece con cada turno y no cabe en el tope de 16 kb del resto del API.
  app.post(VOICE_LLM_PATH, express.json({ limit: '512kb' }), createVoiceCompletions(voiceAgent));

  app.use(express.json({ limit: '16kb' }));

  // Por instancia: da las cabeceras de límite y protege en local. El freno real en producción
  // es el tope de gasto de la llave y la concurrencia reservada.
  const createLimiter = () =>
    rateLimit({
      windowMs: 60_000,
      limit: env.RATE_LIMIT_PER_MINUTE,
      standardHeaders: 'draft-8',
      legacyHeaders: true,
      handler: () => {
        throw new HttpError(
          429,
          'rate-limit-exceeded',
          'Demasiadas solicitudes. Intenta de nuevo en un minuto.',
        );
      },
    });
  const chatLimiter = createLimiter();
  const narrationLimiter = createLimiter();

  const v1 = express.Router();

  v1.get('/health', (_req, res) => {
    const body: Health = {
      status: 'ok',
      service: SERVICE_NAME,
      version: SERVICE_VERSION,
      commit: env.GIT_COMMIT,
      catalog_version: CATALOG_VERSION,
      llm_mode: env.LLM_PROVIDER === 'scripted' ? 'scripted' : 'model',
      voice_mode: env.TTS_PROVIDER === 'browser' ? 'browser' : 'provider',
      call_mode: realtimeCallEnabled(env) ? 'realtime' : 'turns',
    };
    res.json(body);
  });

  v1.get('/portfolio/summary', async (_req, res) => {
    res.json(await deps.repo.getSummary(contextOf(res)));
  });

  // Misma función de dominio que la herramienta `list_invoices` del agente.
  v1.get(
    '/invoices',
    withQuery(ListInvoicesQuerySchema, async (query, _req, res) => {
      const list = await deps.repo.listInvoices(
        contextOf(res),
        {
          status: query.status,
          due_within_days: query.due_within_days,
          customer_id: query.customer_id,
        },
        { limit: query.limit, cursor: query.cursor },
      );
      if ('invalidCursor' in list) throw badParams('El cursor no es válido.');
      res.json(list);
    }),
  );

  v1.post(
    '/chat',
    chatLimiter,
    withBody(PostChatBodySchema, async (body, _req, res) => {
      const ctx = contextOf(res);
      const startedAt = Date.now();

      // Si la persona cierra la pestaña, se cancela el turno: no se sigue pagando al modelo.
      const abort = new AbortController();
      res.on('close', () => {
        if (!res.writableEnded) abort.abort();
      });

      await pipeTurn(res, (emit) =>
        deps.runTurn(ctx, { message: body.message, history: body.history }, emit, abort.signal),
      );

      log({
        event: 'turn',
        request_id: ctx.request_id,
        message_chars: body.message.length,
        history_items: body.history.length,
        duration_ms: Date.now() - startedAt,
        aborted: abort.signal.aborted,
      });
    }),
  );

  /**
   * Acción aprobada por la persona. El cliente manda solo identificadores: el servidor relee
   * las facturas y arma el mensaje con la misma función que armó el borrador. Así ni el modelo
   * ni el navegador pueden colar texto o montos en algo "aprobado".
   *
   * Sin base de datos, la idempotencia es determinista: el id se deriva de la llave, de modo
   * que un reintento que caiga en otra instancia devuelve el mismo recordatorio.
   */
  v1.post(
    '/reminders',
    withBody(CreateReminderBodySchema, async (body, req, res) => {
      const ctx = contextOf(res);
      const key = req.get('idempotency-key');
      if (!key || !isUuid(key)) {
        throw badParams('Falta la cabecera Idempotency-Key con un UUID.');
      }

      const customer = await deps.repo.getCustomer(ctx, body.customer_id);
      if (!customer) throw badParams('El cliente no existe.');

      const wanted = [...new Set(body.invoice_ids)];
      const invoices = await deps.repo.getOpenInvoices(ctx, body.customer_id, wanted);
      if (invoices.length !== wanted.length) {
        throw badParams('Alguna factura no existe, no es de ese cliente o ya no tiene saldo.');
      }

      const reminder: Reminder = {
        ...buildReminderDraft({
          customer,
          invoices,
          template_id: body.template_id,
          today: ctx.today,
        }),
        reminder_id: uuidv5(key, REMINDER_NAMESPACE),
        status: 'simulated',
        created_at: ctx.now.toISOString(),
      };
      await deps.outbox.record(ctx, reminder);
      res.status(201).json(reminder);
    }),
  );

  /**
   * Explicación en voz de lo que muestran unos bloques. El cliente manda de dónde salió cada
   * bloque, no sus datos: el servidor vuelve a consultar y redacta. No pasa por ningún modelo,
   * así que no cuesta tokens, y devuelve texto: la voz la pone el navegador.
   */
  v1.post(
    '/narrations',
    narrationLimiter,
    withBody(CreateNarrationBodySchema, async (body, _req, res) => {
      const ctx = contextOf(res);
      let narration: Narration;
      try {
        narration = await deps.narrate(ctx, body);
      } catch (error) {
        if (error instanceof NarrationError) throw badParams(error.message);
        throw error;
      }
      log({
        event: 'narration',
        request_id: ctx.request_id,
        mode: narration.mode,
        voice: narration.voice,
        blocks: body.blocks.length,
        segments: narration.segments.length,
        spoken_chars: narration.segments.reduce((sum, item) => sum + item.spoken.length, 0),
      });
      res.setHeader('cache-control', 'no-store');
      res.json(narration);
    }),
  );

  /**
   * Frases fijas de la llamada (saludo, "no te escuché"). El cliente manda solo cuál; el texto
   * está en el contrato. No existe una ruta que sintetice texto libre: sería un sintetizador
   * abierto pagado con la llave del proveedor.
   */
  v1.post(
    '/voice/phrases',
    narrationLimiter,
    withBody(CreateVoicePhraseBodySchema, async (body, _req, res) => {
      res.setHeader('cache-control', 'no-store');
      res.json(await deps.speakPhrase(contextOf(res), body.phrase));
    }),
  );

  // Pocas por minuto: cada llamada abierta consume minutos del proveedor de voz.
  const sessionLimiter = rateLimit({
    windowMs: 60_000,
    limit: 6,
    standardHeaders: 'draft-8',
    legacyHeaders: true,
    handler: () => {
      throw new HttpError(429, 'rate-limit-exceeded', 'Demasiadas llamadas. Intenta en un minuto.');
    },
  });
  v1.post('/voice/sessions', sessionLimiter, createVoiceSession(voiceAgent));

  v1.all(
    [
      '/health',
      '/portfolio/summary',
      '/invoices',
      '/chat',
      '/reminders',
      '/narrations',
      '/voice/phrases',
      '/voice/sessions',
      '/voice/llm/v1/chat/completions',
    ],
    methodNotAllowed,
  );

  app.use('/api/v1', v1);
  app.use(notFound);
  app.use(errorHandler(log));

  return app;
}

const methodNotAllowed: RequestHandler = () => {
  throw new HttpError(405, 'method-not-allowed', 'Método no permitido para esta ruta.');
};

const notFound: RequestHandler = () => {
  throw new HttpError(404, 'not-found', 'La ruta no existe.');
};

function errorHandler(log: (entry: Record<string, unknown>) => void): ErrorRequestHandler {
  return (error, _req, res, next) => {
    // Con el stream ya iniciado no se puede responder JSON: Express cierra la conexión.
    if (res.headersSent) return next(error);
    const httpError = toHttpError(error);
    if (httpError.status >= 500) {
      log({
        event: 'error',
        request_id: contextOf(res)?.request_id ?? null,
        message: error instanceof Error ? error.message : String(error),
      });
    }
    res.status(httpError.status).json(httpError.toBody());
  };
}
