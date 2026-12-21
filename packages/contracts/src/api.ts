import { z } from 'zod';
import { CallModeSchema, VoiceModeSchema } from './common.js';
import { SurfaceSchema } from './surface.js';

/** Entrada de rutas, con mensajes en español, y partes del stream del agente. */

export const CHAT_LIMITS = {
  messageMaxChars: 500,
  historyMaxItems: 6,
  historyItemMaxChars: 1000,
} as const;

/** El historial es solo texto: nunca bloques de herramienta ni superficies. */
export const PostChatBodySchema = z.object({
  message: z
    .string({ error: 'Escribe una pregunta.' })
    .trim()
    .min(1, { error: 'Escribe una pregunta.' })
    .max(CHAT_LIMITS.messageMaxChars, { error: 'La pregunta es demasiado larga.' }),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        text: z.string().max(CHAT_LIMITS.historyItemMaxChars),
      }),
    )
    .max(CHAT_LIMITS.historyMaxItems, { error: 'El historial es demasiado largo.' })
    .default([]),
});
export type PostChatBody = z.infer<typeof PostChatBodySchema>;

export const LIST_LIMITS = [10, 20, 30, 50, 100] as const;

export const ListInvoicesQuerySchema = z.object({
  status: z.enum(['open', 'overdue', 'pending', 'partial', 'paid']).default('open'),
  due_within_days: z.coerce.number().int().min(0).max(365).optional(),
  customer_id: z.coerce.number().int().positive().optional(),
  limit: z.coerce
    .number()
    .refine((value) => (LIST_LIMITS as readonly number[]).includes(value), {
      error: 'limit debe ser 10, 20, 30, 50 o 100.',
    })
    .default(20),
  cursor: z.string().max(200).optional(),
});
export type ListInvoicesQuery = z.infer<typeof ListInvoicesQuerySchema>;

export const HealthSchema = z.object({
  status: z.literal('ok'),
  service: z.string(),
  version: z.string(),
  commit: z.string(),
  catalog_version: z.string(),
  llm_mode: z.enum(['model', 'scripted']),
  /** Opcional al leer: un API anterior a la voz de proveedor no lo manda. */
  voice_mode: VoiceModeSchema.default('browser'),
  call_mode: CallModeSchema.default('turns'),
});
export type Health = z.infer<typeof HealthSchema>;

// --- Partes de datos del stream (AI SDK v6): `data-surface`, `data-status`, `data-turn` -------

export const StatusPartSchema = z.object({
  step: z.enum(['thinking', 'reading', 'rendering']),
  label: z.string(),
});
export type StatusPart = z.infer<typeof StatusPartSchema>;

export const TurnModeSchema = z.enum(['model', 'scripted']);
export type TurnMode = z.infer<typeof TurnModeSchema>;

/** Cierre del turno: cómo se respondió y qué se descartó. */
export const TurnPartSchema = z.object({
  request_id: z.string(),
  mode: TurnModeSchema,
  fallback_reason: z.string().nullable(),
  dropped_blocks: z.int().nonnegative(),
});
export type TurnPart = z.infer<typeof TurnPartSchema>;

/** Mapa de partes de datos para tipar `useChat` y `createUIMessageStream`. */
export const dataPartSchemas = {
  surface: SurfaceSchema,
  status: StatusPartSchema,
  turn: TurnPartSchema,
} as const;

export type CarteraDataParts = {
  surface: z.infer<typeof SurfaceSchema>;
  status: StatusPart;
  turn: TurnPart;
};
