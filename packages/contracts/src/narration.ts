import { z } from 'zod';
import { IsoDateSchema, VoiceModeSchema } from './common.js';
import { SourceSchema } from './surface.js';

/**
 * Narración: la misma respuesta, para ser dicha en voz alta. Repite la regla de la superficie:
 * quien redacta no pone cifras; las pone el servidor a partir de los datos.
 */

export const NARRATION_LIMITS = {
  maxBlocks: 8,
  /** Consultas distintas que se vuelven a ejecutar para narrar. */
  maxSources: 6,
  maxSegments: 4,
} as const;

/** Bloques ligados a datos: son los que se pueden explicar. */
export const NARRATABLE_BLOCKS = [
  'kpi',
  'bar_chart',
  'line_chart',
  'aging_chart',
  'invoice_table',
  'debtor_table',
  'reminder_draft',
] as const;
export type NarratableBlock = (typeof NARRATABLE_BLOCKS)[number];

/**
 * El cliente manda de cada bloque visible solo su tipo y de dónde salió (`source`), nunca los
 * datos: el servidor vuelve a consultar. Lo que está en pantalla no es fuente de cifras.
 */
export const CreateNarrationBodySchema = z.object({
  blocks: z
    .array(z.object({ type: z.enum(NARRATABLE_BLOCKS), source: SourceSchema }))
    .min(1, { error: 'Indica qué bloques explicar.' })
    .max(NARRATION_LIMITS.maxBlocks, { error: 'Demasiados bloques para explicar.' }),
  /** `false` pide solo el texto: quien lo va a decir es otro (el agente de voz de la llamada). */
  speech: z.boolean().default(true),
});
/** Lo que manda el cliente: `speech` es opcional y vale `true` si falta. */
export type CreateNarrationBody = z.input<typeof CreateNarrationBodySchema>;

/**
 * Una frase, resuelta dos veces desde el mismo dato: `spoken` lleva la cifra redondeada y en
 * palabras (lo que se oye); `caption`, la cifra exacta con formato de pantalla (el subtítulo).
 */
/** Audio ya sintetizado de una frase. Viaja dentro de la respuesta, nunca por una URL aparte. */
export const SpeechAudioSchema = z.object({
  media_type: z.literal('audio/mpeg'),
  base64: z.string().min(1),
});
export type SpeechAudio = z.infer<typeof SpeechAudioSchema>;

export const NarrationSegmentSchema = z.object({
  spoken: z.string().min(1),
  caption: z.string().min(1),
  /** Presente solo con voz de proveedor: es `spoken` dicho por esa voz. */
  audio: SpeechAudioSchema.optional(),
});
export type NarrationSegment = z.infer<typeof NarrationSegmentSchema>;

export const NarrationSchema = z.object({
  as_of: IsoDateSchema,
  /** `template`: la redactó el servidor con plantillas. `model`: la redactó un modelo con marcadores. */
  mode: z.enum(['template', 'model']),
  /** O todas las frases traen audio (`provider`) o ninguna: no se mezclan dos voces. */
  voice: VoiceModeSchema.default('browser'),
  segments: z.array(NarrationSegmentSchema).min(1).max(NARRATION_LIMITS.maxSegments),
});
export type Narration = z.infer<typeof NarrationSchema>;

/**
 * Frases fijas del agente en una llamada. No llevan datos ni cifras. Viven en el contrato porque
 * el cliente las muestra como subtítulo y el servidor es el único que las manda sintetizar: no
 * existe una ruta que convierta en voz un texto que llegue del navegador.
 */
export const VOICE_PHRASES = {
  greeting: 'Hola, soy el agente de tu cartera. Pregúntame lo que quieras sobre tu cobranza.',
  not_heard: 'No te escuché. Toca «Hablar» cuando quieras seguir.',
  no_answer: 'No pude armar esa respuesta. Prueba con otra pregunta.',
  no_explanation: 'No pude preparar la explicación. Inténtalo de nuevo.',
  limit_reached: 'Llegamos al límite de esta llamada de demostración. Gracias por probarla.',
  /** Lo que el agente dice de inmediato mientras se arma la respuesta en pantalla. */
  checking: 'Déjame revisar.',
  farewell: 'Con gusto. Hasta luego.',
} as const;
export type VoicePhraseId = keyof typeof VOICE_PHRASES;

export const CreateVoicePhraseBodySchema = z.object({
  phrase: z.enum(Object.keys(VOICE_PHRASES) as [VoicePhraseId, ...VoicePhraseId[]], {
    error: 'Esa frase no existe.',
  }),
});
export type CreateVoicePhraseBody = z.infer<typeof CreateVoicePhraseBodySchema>;

export const VoicePhraseSchema = z.object({
  voice: VoiceModeSchema,
  segment: NarrationSegmentSchema,
});
export type VoicePhrase = z.infer<typeof VoicePhraseSchema>;

/**
 * ¿La persona se está despidiendo? Lo deciden igual el cliente (para no lanzar una pregunta al
 * agente) y el servidor (para responder la despedida): por eso vive en el contrato.
 */
export function isFarewell(text: string): boolean {
  const plain = text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z\s]/g, ' ')
    .trim();
  if (!plain || plain.split(/\s+/).length > 8) return false;
  return /\b(adios|hasta luego|hasta pronto|nos vemos|eso es todo|seria todo|es todo|nada mas)\b|^(no\s+)?(muchas\s+)?gracias\b/.test(
    plain,
  );
}

/**
 * Mensajes que el cliente le manda al agente de voz durante una llamada en tiempo real. No son
 * texto para decir: son una petición a este servidor, que hace de modelo del agente y contesta
 * con palabras que él mismo redacta.
 */
export const VoiceAgentMessageSchema = z.discriminatedUnion('cartera', [
  /** "Explica lo que muestran estos bloques": viaja de dónde salió cada uno, nunca sus datos. */
  z.object({
    cartera: z.literal('narrate'),
    blocks: CreateNarrationBodySchema.shape.blocks,
  }),
  z.object({ cartera: z.literal('phrase'), id: CreateVoicePhraseBodySchema.shape.phrase }),
]);
export type VoiceAgentMessage = z.infer<typeof VoiceAgentMessageSchema>;

/** Credencial de corta vida para abrir una llamada con el agente de voz. */
export const VoiceSessionSchema = z.object({ token: z.string().min(1) });
export type VoiceSession = z.infer<typeof VoiceSessionSchema>;
