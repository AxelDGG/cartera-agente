import { z } from 'zod';
import { IdSchema, IsoDateSchema, MoneySchema, YearMonthSchema } from './common.js';
import { CollectionStatusSchema, PaymentMethodSchema } from './domain.js';

/** Vistas de lectura: lo que devuelven el dominio, las rutas REST y las herramientas del agente. */

export const PortfolioSummarySchema = z.object({
  as_of: IsoDateSchema,
  currency: z.literal('MXN'),
  total_receivable: MoneySchema,
  total_overdue: MoneySchema,
  due_within_7_days: MoneySchema,
  average_days_to_collect: z.number().nonnegative(),
  customers_with_balance: z.int().nonnegative(),
  open_invoices: z.int().nonnegative(),
});
export type PortfolioSummary = z.infer<typeof PortfolioSummarySchema>;

export const DebtorRowSchema = z.object({
  customer_id: IdSchema,
  display_name: z.string(),
  tax_id: z.string(),
  amount_remaining: MoneySchema,
  amount_overdue: MoneySchema,
  oldest_days_overdue: z.int().nonnegative(),
  open_invoices: z.int().nonnegative(),
});
export type DebtorRow = z.infer<typeof DebtorRowSchema>;

export const DebtorRankingSchema = z.object({
  as_of: IsoDateSchema,
  rows: z.array(DebtorRowSchema),
  total_receivable: MoneySchema,
  /** Suma de los deudores listados. */
  top_amount: MoneySchema,
  /** Parte de la cartera que concentran los deudores listados, de 0 a 1. */
  top_share: z.number().min(0).max(1),
  top_overdue: MoneySchema,
});
export type DebtorRanking = z.infer<typeof DebtorRankingSchema>;

export const InvoiceRowSchema = z.object({
  invoice_id: IdSchema,
  customer_id: IdSchema,
  customer_display_name: z.string(),
  customer_tax_id: z.string(),
  series: z.string(),
  invoice_num: z.string(),
  invoice_date: IsoDateSchema,
  date_due: IsoDateSchema,
  amount_total: MoneySchema,
  amount_remaining: MoneySchema,
  payment_method: PaymentMethodSchema,
  collection_status: CollectionStatusSchema,
  /** Negativo si ya venció. */
  days_until_due: z.int(),
});
export type InvoiceRow = z.infer<typeof InvoiceRowSchema>;

export const InvoiceListSchema = z.object({
  as_of: IsoDateSchema,
  rows: z.array(InvoiceRowSchema),
  total_count: z.int().nonnegative(),
  total_remaining: MoneySchema,
  nextCursor: z.string().nullable(),
});
export type InvoiceList = z.infer<typeof InvoiceListSchema>;

export const AGING_BUCKETS = ['current', '1-30', '31-60', '61-90', '90+'] as const;
export const AgingBucketSchema = z.object({
  bucket: z.enum(AGING_BUCKETS),
  amount: MoneySchema,
  invoices: z.int().nonnegative(),
});
export type AgingBucket = z.infer<typeof AgingBucketSchema>;

export const AgingSchema = z.object({
  as_of: IsoDateSchema,
  buckets: z.array(AgingBucketSchema).length(AGING_BUCKETS.length),
  total_receivable: MoneySchema,
});
export type Aging = z.infer<typeof AgingSchema>;

export const CollectionsPointSchema = z.object({
  month: YearMonthSchema,
  amount_collected: MoneySchema,
  amount_invoiced: MoneySchema,
});
export type CollectionsPoint = z.infer<typeof CollectionsPointSchema>;

export const CollectionsTrendSchema = z.object({
  as_of: IsoDateSchema,
  points: z.array(CollectionsPointSchema),
  /** Cobrado del mes en curso menos el del mes anterior. */
  change_vs_previous_month: MoneySchema,
});
export type CollectionsTrend = z.infer<typeof CollectionsTrendSchema>;

export const REMINDER_TEMPLATES = ['friendly', 'firm'] as const;
export const ReminderTemplateSchema = z.enum(REMINDER_TEMPLATES);
export type ReminderTemplate = z.infer<typeof ReminderTemplateSchema>;

/** Borrador de recordatorio. El texto lo arma el servidor a partir de las facturas. */
export const ReminderDraftSchema = z.object({
  customer_id: IdSchema,
  customer_display_name: z.string(),
  customer_tax_id: z.string(),
  invoice_ids: z.array(IdSchema).min(1),
  template_id: ReminderTemplateSchema,
  channel: z.literal('whatsapp'),
  amount_total: MoneySchema,
  oldest_date_due: IsoDateSchema,
  message: z.string(),
});
export type ReminderDraft = z.infer<typeof ReminderDraftSchema>;

export const ReminderSchema = ReminderDraftSchema.extend({
  reminder_id: z.uuid(),
  status: z.literal('simulated'),
  created_at: z.iso.datetime(),
});
export type Reminder = z.infer<typeof ReminderSchema>;

/** Tipos de resultado que una herramienta puede dejar en el almacén del turno. */
export const DATA_KINDS = [
  'portfolio_summary',
  'debtor_ranking',
  'invoice_list',
  'aging',
  'collections_trend',
  'reminder_draft',
] as const;
export type DataKind = (typeof DATA_KINDS)[number];
