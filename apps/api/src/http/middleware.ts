import { randomUUID } from 'node:crypto';
import type { Request, RequestHandler, Response } from 'express';
import type { z } from 'zod';
import { createRequestContext, type Clock, type RequestContext } from '../context.js';
import { HttpError, badParams } from './errors.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/** Crea el contexto de la petición y devuelve su id en `x-request-id`. */
export function requestContext(clock: Clock): RequestHandler {
  return (_req, res, next) => {
    const ctx = createRequestContext({ request_id: randomUUID(), clock });
    res.locals.ctx = ctx;
    res.setHeader('x-request-id', ctx.request_id);
    next();
  };
}

export function contextOf(res: Response): RequestContext {
  return res.locals.ctx as RequestContext;
}

/**
 * El navegador ve un solo origen, así que no se monta CORS. Un POST con `Origin` de otro
 * sitio se rechaza; las llamadas sin `Origin` (curl, servidor a servidor) pasan.
 */
export function originGuard(allowedOrigins: readonly string[]): RequestHandler {
  const allowed = new Set(allowedOrigins);
  return (req, _res, next) => {
    const origin = req.get('origin');
    if (SAFE_METHODS.has(req.method) || !origin) return next();
    const sameHost = origin === `${req.protocol}://${req.get('host')}`;
    if (sameHost || allowed.has(origin)) return next();
    throw new HttpError(403, 'origin-not-allowed', 'Origen no permitido.');
  };
}

function firstIssue(error: z.ZodError): string {
  return error.issues[0]?.message ?? 'Parámetros inválidos.';
}

/** Valida el cuerpo con el esquema de `contracts` y entrega el valor ya tipado al manejador. */
export function withBody<Schema extends z.ZodType>(
  schema: Schema,
  handler: (body: z.output<Schema>, req: Request, res: Response) => Promise<void> | void,
): RequestHandler {
  return async (req, res) => {
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) throw badParams(firstIssue(parsed.error));
    await handler(parsed.data, req, res);
  };
}

/** Igual que `withBody`, para parámetros de consulta (`req.query` es de solo lectura). */
export function withQuery<Schema extends z.ZodType>(
  schema: Schema,
  handler: (query: z.output<Schema>, req: Request, res: Response) => Promise<void> | void,
): RequestHandler {
  return async (req, res) => {
    const parsed = schema.safeParse(req.query);
    if (!parsed.success) throw badParams(firstIssue(parsed.error));
    await handler(parsed.data, req, res);
  };
}
