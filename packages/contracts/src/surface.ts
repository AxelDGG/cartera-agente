import { z } from 'zod';
import {
  AgingBucketSchema,
  CollectionsPointSchema,
  DebtorRowSchema,
  InvoiceRowSchema,
  ReminderDraftSchema,
  type DataKind,
} from './views.js';
import { IsoDateSchema, MoneySchema } from './common.js';

/**
 * Dos contratos para la interfaz generada:
 *
 * - `SurfaceSpec`: lo que escribe el planificador (modelo o guion). Elige bloques y a qué
 *   resultado se ligan (`data_ref`). Nunca lleva cifras.
 * - `Surface`: lo que emite el servidor. Los mismos bloques ya hidratados con datos del
 *   repositorio, más `source` para poder rehidratarlos fuera del turno.
 */

/** Referencia a un resultado de herramienta dentro del turno: `d1`, `d2`, ... */
export const DataRefSchema = z.string().regex(/^d[1-9]\d?$/);

export const KPI_METRICS_BY_KIND = {
  portfolio_summary: [
    'total_receivable',
    'total_overdue',
    'due_within_7_days',
    'average_days_to_collect',
  ],
  debtor_ranking: ['top_share', 'top_debtor', 'top_overdue'],
} as const;

export const KpiMetricSchema = z.enum([
  ...KPI_METRICS_BY_KIND.portfolio_summary,
  ...KPI_METRICS_BY_KIND.debtor_ranking,
]);
export type KpiMetric = z.infer<typeof KpiMetricSchema>;

/** Qué tipo de resultado acepta cada bloque ligado a datos. La validación rechaza lo demás. */
export const BLOCK_ACCEPTS = {
  kpi: ['portfolio_summary', 'debtor_ranking'],
  bar_chart: ['debtor_ranking'],
  line_chart: ['collections_trend'],
  aging_chart: ['aging'],
  invoice_table: ['invoice_list'],
  debtor_table: ['debtor_ranking'],
  reminder_draft: ['reminder_draft'],
} as const satisfies Record<string, readonly DataKind[]>;

const PLACEHOLDER = /\{\{\s*d[1-9]\d?\.[a-z_][a-z0-9_]*\s*\}\}/g;

/**
 * Regla de dígitos: el planificador no escribe cifras. En texto libre usa marcadores
 * `{{d1.total_overdue}}` que resuelve el servidor. Devuelve `true` si quedan dígitos sueltos.
 */
export function hasLooseDigits(text: string): boolean {
  return /\d/.test(text.replace(PLACEHOLDER, ''));
}

/** Marcadores presentes en un texto, como pares `{ ref, field }`. */
export function findPlaceholders(text: string): Array<{ raw: string; ref: string; field: string }> {
  return [...text.matchAll(PLACEHOLDER)].map((match) => {
    const inner = match[0].slice(2, -2).trim();
    const dot = inner.indexOf('.');
    return { raw: match[0], ref: inner.slice(0, dot), field: inner.slice(dot + 1) };
  });
}

const FreeTextSchema = z.string().trim().min(1).max(400);
const CalloutToneSchema = z.enum(['info', 'warning']);
const RowActionSchema = z.enum(['prepare-reminder']);

// --- SurfaceSpec: lo que escribe el planificador ---------------------------------------------

export const BlockSpecSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('kpi'), data_ref: DataRefSchema, metric: KpiMetricSchema }),
  z.object({ type: z.literal('bar_chart'), data_ref: DataRefSchema }),
  z.object({ type: z.literal('line_chart'), data_ref: DataRefSchema }),
  z.object({ type: z.literal('aging_chart'), data_ref: DataRefSchema }),
  z.object({
    type: z.literal('invoice_table'),
    data_ref: DataRefSchema,
    row_action: RowActionSchema.nullable().default(null),
  }),
  z.object({ type: z.literal('debtor_table'), data_ref: DataRefSchema }),
  z.object({ type: z.literal('reminder_draft'), data_ref: DataRefSchema }),
  z.object({ type: z.literal('text'), text: FreeTextSchema }),
  z.object({ type: z.literal('callout'), tone: CalloutToneSchema, text: FreeTextSchema }),
]);
export type BlockSpec = z.infer<typeof BlockSpecSchema>;

export const SurfaceSpecSchema = z.object({
  title: z.string().trim().min(1).max(80),
  blocks: z.array(BlockSpecSchema).min(1).max(8),
});
export type SurfaceSpec = z.infer<typeof SurfaceSpecSchema>;

// --- Surface: lo que emite el servidor --------------------------------------------------------

/** De dónde salió el dato de un bloque: permite volver a consultarlo fuera del turno. */
export const SourceSchema = z.object({
  tool: z.string(),
  args: z.record(z.string(), z.unknown()),
});
export type Source = z.infer<typeof SourceSchema>;

export const BlockSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('kpi'),
    metric: KpiMetricSchema,
    label: z.string(),
    value: z.number().finite(),
    format: z.enum(['money', 'days', 'percent']),
    detail: z.string().nullable(),
    tone: z.enum(['default', 'danger']),
    source: SourceSchema,
  }),
  z.object({
    type: z.literal('bar_chart'),
    title: z.string(),
    aria_label: z.string(),
    items: z.array(z.object({ label: z.string(), value: MoneySchema })),
    source: SourceSchema,
  }),
  z.object({
    type: z.literal('line_chart'),
    title: z.string(),
    aria_label: z.string(),
    points: z.array(CollectionsPointSchema),
    source: SourceSchema,
  }),
  z.object({
    type: z.literal('aging_chart'),
    title: z.string(),
    aria_label: z.string(),
    buckets: z.array(AgingBucketSchema),
    source: SourceSchema,
  }),
  z.object({
    type: z.literal('invoice_table'),
    title: z.string(),
    rows: z.array(InvoiceRowSchema),
    total_count: z.int().nonnegative(),
    total_remaining: MoneySchema,
    row_action: RowActionSchema.nullable(),
    source: SourceSchema,
  }),
  z.object({
    type: z.literal('debtor_table'),
    title: z.string(),
    rows: z.array(DebtorRowSchema),
    source: SourceSchema,
  }),
  z.object({
    type: z.literal('reminder_draft'),
    draft: ReminderDraftSchema,
    source: SourceSchema,
  }),
  z.object({ type: z.literal('text'), text: z.string() }),
  z.object({ type: z.literal('callout'), tone: CalloutToneSchema, text: z.string() }),
]);
export type Block = z.infer<typeof BlockSchema>;
export type BlockType = Block['type'];
export type BlockOf<T extends BlockType> = Extract<Block, { type: T }>;

export const SurfaceSchema = z.object({
  surface_id: z.string(),
  catalog_version: z.string(),
  title: z.string(),
  /**
   * Día de los datos, en hora de México. Lo pone el servidor. Es opcional solo para leer
   * superficies de un API anterior durante un despliegue.
   */
  as_of: IsoDateSchema.optional(),
  blocks: z.array(BlockSchema),
});
export type Surface = z.infer<typeof SurfaceSchema>;

// --- Eventos de interfaz: lo que el renderer le pide a la página ------------------------------

export const CreateReminderBodySchema = z.object({
  customer_id: z.int({ error: 'customer_id debe ser un entero.' }).positive(),
  invoice_ids: z
    .array(z.int().positive())
    .min(1, { error: 'Indica al menos una factura.' })
    .max(20, { error: 'Máximo 20 facturas por recordatorio.' }),
  template_id: z.enum(['friendly', 'firm'], { error: 'template_id no es válido.' }),
});
export type CreateReminderBody = z.infer<typeof CreateReminderBodySchema>;

export const SurfaceActionSchema = z.discriminatedUnion('type', [
  /** Lanza otro turno del agente (por ejemplo "Preparar recordatorio" en una fila). */
  z.object({ type: z.literal('ask'), prompt: z.string().min(1).max(500) }),
  /** Acción con efecto: siempre pasa por confirmación y por REST. */
  z.object({
    type: z.literal('mutation'),
    name: z.literal('create_reminder'),
    payload: CreateReminderBodySchema,
  }),
]);
export type SurfaceAction = z.infer<typeof SurfaceActionSchema>;
