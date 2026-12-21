import { timingSafeEqual } from 'node:crypto';
import type { RequestHandler } from 'express';
import { z } from 'zod';
import {
  VOICE_PHRASES,
  VoiceAgentMessageSchema,
  isFarewell,
  type VoiceSession,
} from '@cartera/contracts';
import { NarrationError, type Narrate } from '../agent/narration.js';
import type { Env } from '../config/env.js';
import { HttpError, badParams } from './errors.js';
import { contextOf } from './middleware.js';

/**
 * Llamada en tiempo real. Un agente de voz (ElevenLabs Agents) pone los oídos, la voz y los
 * turnos, y usa este servidor como su "modelo": cada vez que le toca hablar nos pregunta qué
 * decir con el formato de Chat Completions, y aquí se contesta con texto redactado por el
 * servidor. Así el proveedor mueve el audio y las cifras siguen saliendo de los datos.
 *
 * Lo que decimos depende del último mensaje:
 * - Una petición del cliente (`VoiceAgentMessage`): la explicación de unos bloques o una frase
 *   fija del contrato.
 * - Cualquier otra cosa es lo que la persona dijo en voz alta. El cliente ya recibió esa misma
 *   transcripción y está armando la respuesta en pantalla; aquí solo se acusa recibo. Cuando la
 *   respuesta está lista, el cliente manda la petición de explicarla.
 */

const TOKEN_URL = 'https://api.elevenlabs.io/v1/convai/conversation/token';

export interface VoiceAgentDeps {
  readonly env: Env;
  readonly narrate: Narrate;
  readonly log: (entry: Record<string, unknown>) => void;
  /** Se inyecta en pruebas para no salir a la red. */
  readonly fetch?: typeof globalThis.fetch;
}

/** `true` si la llamada en tiempo real está configurada completa. */
export function realtimeCallEnabled(env: Env): boolean {
  return Boolean(env.ELEVENLABS_API_KEY && env.ELEVENLABS_AGENT_ID && env.VOICE_AGENT_SECRET);
}

const unavailable = () =>
  new HttpError(503, 'voice-unavailable', 'La llamada en tiempo real no está disponible.');

/**
 * Abre una llamada: pide al proveedor una credencial de corta vida para el agente, que es
 * privado. La llave del proveedor nunca sale del servidor.
 */
export function createVoiceSession(deps: VoiceAgentDeps): RequestHandler {
  const request = deps.fetch ?? globalThis.fetch;
  return async (_req, res) => {
    const { env } = deps;
    if (!realtimeCallEnabled(env)) throw unavailable();

    const response = await request(
      `${TOKEN_URL}?agent_id=${encodeURIComponent(env.ELEVENLABS_AGENT_ID!)}`,
      { headers: { 'xi-api-key': env.ELEVENLABS_API_KEY! }, signal: AbortSignal.timeout(8_000) },
    ).catch(() => null);
    const token = response?.ok
      ? ((await response.json().catch(() => null)) as { token?: unknown } | null)?.token
      : null;
    if (typeof token !== 'string' || !token) {
      // Sin minutos, sin permiso o sin red: el cliente cae a la llamada por turnos.
      deps.log({
        event: 'voice_session_failed',
        request_id: contextOf(res).request_id,
        status: response?.status ?? null,
      });
      throw unavailable();
    }

    const body: VoiceSession = { token };
    res.setHeader('cache-control', 'no-store');
    res.json(body);
  };
}

/** Lo mínimo que se lee de una petición de Chat Completions: los mensajes. */
const CompletionBodySchema = z.object({
  messages: z
    .array(z.object({ role: z.string(), content: z.unknown() }))
    .min(1, { error: 'Faltan los mensajes.' }),
});

/** El contenido puede venir como texto o como partes `{ type: 'text', text }`. */
function textOf(content: unknown): string {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content
    .map((part) =>
      part && typeof part === 'object' && 'text' in part && typeof part.text === 'string'
        ? part.text
        : '',
    )
    .join(' ');
}

function authorized(header: string | undefined, secret: string): boolean {
  const given = Buffer.from(header?.replace(/^Bearer\s+/i, '') ?? '');
  const expected = Buffer.from(secret);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/** Decide qué dice el agente. Devuelve frases sueltas: cada una viaja en su propio fragmento. */
async function reply(
  deps: VoiceAgentDeps,
  ctx: ReturnType<typeof contextOf>,
  said: string,
): Promise<{ kind: string; sentences: string[] }> {
  let request: unknown = null;
  const trimmed = said.trim();
  if (trimmed.startsWith('{')) {
    try {
      request = JSON.parse(trimmed);
    } catch {
      // No era una petición del cliente: se trata como algo dicho en voz alta.
    }
  }
  const parsed = VoiceAgentMessageSchema.safeParse(request);
  const message = parsed.success ? parsed.data : null;

  if (message?.cartera === 'phrase') {
    return { kind: 'phrase', sentences: [VOICE_PHRASES[message.id]] };
  }
  if (message?.cartera === 'narrate') {
    try {
      // Solo texto: la voz la pone el agente, no nuestro sintetizador.
      const narration = await deps.narrate(ctx, { blocks: message.blocks, speech: false });
      return { kind: 'narration', sentences: narration.segments.map((item) => item.spoken) };
    } catch (error) {
      if (!(error instanceof NarrationError)) throw error;
      return { kind: 'no-answer', sentences: [VOICE_PHRASES.no_answer] };
    }
  }
  return isFarewell(said)
    ? { kind: 'farewell', sentences: [VOICE_PHRASES.farewell] }
    : { kind: 'checking', sentences: [VOICE_PHRASES.checking] };
}

/**
 * `POST …/v1/chat/completions` para el agente de voz. Responde en SSE con fragmentos
 * `chat.completion.chunk`, una frase por fragmento para que el agente empiece a hablar pronto.
 */
export function createVoiceCompletions(deps: VoiceAgentDeps): RequestHandler {
  return async (req, res) => {
    const secret = deps.env.VOICE_AGENT_SECRET;
    if (!secret) throw unavailable();
    if (!authorized(req.get('authorization'), secret)) {
      // Si el proveedor manda la credencial en otra cabecera, aquí se nota; nunca su valor.
      deps.log({
        event: 'voice_llm_unauthorized',
        request_id: contextOf(res).request_id,
        has_authorization: Boolean(req.get('authorization')),
        path: req.path,
      });
      throw new HttpError(401, 'unauthorized', 'Credencial inválida.');
    }

    const body = CompletionBodySchema.safeParse(req.body);
    if (!body.success) throw badParams(body.error.issues[0]?.message ?? 'Cuerpo inválido.');
    const lastUser = body.data.messages.findLast((message) => message.role === 'user');

    const ctx = contextOf(res);
    const startedAt = Date.now();
    const { kind, sentences } = await reply(deps, ctx, textOf(lastUser?.content));

    const id = `chatcmpl-${ctx.request_id}`;
    const created = Math.floor(startedAt / 1000);
    const chunk = (delta: Record<string, unknown>, finish_reason: string | null = null) =>
      `data: ${JSON.stringify({
        id,
        object: 'chat.completion.chunk',
        created,
        model: 'cartera-narrator',
        choices: [{ index: 0, delta, finish_reason }],
      })}\n\n`;

    res.status(200);
    res.setHeader('content-type', 'text/event-stream; charset=utf-8');
    res.setHeader('cache-control', 'no-cache, no-store');
    res.write(chunk({ role: 'assistant', content: '' }));
    for (const sentence of sentences) res.write(chunk({ content: `${sentence} ` }));
    res.write(chunk({}, 'stop'));
    res.end('data: [DONE]\n\n');

    // Qué tipo de respuesta fue y cuánto pesó; nunca lo que se dijo.
    deps.log({
      event: 'voice_llm',
      request_id: ctx.request_id,
      kind,
      path: req.path,
      messages: body.data.messages.length,
      chars: sentences.reduce((sum, sentence) => sum + sentence.length, 0),
      duration_ms: Date.now() - startedAt,
    });
  };
}
