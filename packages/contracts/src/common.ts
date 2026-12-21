import { z } from 'zod';

/**
 * Versión del catálogo de bloques. Viaja en cada superficie: si el cliente tiene otra
 * (pestaña abierta durante un despliegue), muestra el texto en lugar de adivinar.
 */
export const CATALOG_VERSION = '1';

/** Pesos mexicanos como número con dos decimales, igual que el API público de Savio. */
export const MoneySchema = z.number().finite();

/** Fecha de calendario `YYYY-MM-DD`, sin zona horaria. */
export const IsoDateSchema = z.iso.date();

export const IdSchema = z.int().positive();

/** Mes de calendario `YYYY-MM`. */
export const YearMonthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);

/** Forma única de error del API: texto en español y código en kebab-case. */
export const ApiErrorSchema = z.object({
  error: z.string(),
  errorCode: z.string().nullable(),
});
export type ApiError = z.infer<typeof ApiErrorSchema>;

export const ERROR_CODES = [
  'bad-params',
  'not-found',
  'method-not-allowed',
  'origin-not-allowed',
  'rate-limit-exceeded',
  'payload-too-large',
  'agent-timeout',
  'provider-unavailable',
  'internal-error',
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];
