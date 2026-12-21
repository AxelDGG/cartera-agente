import { z } from 'zod';
import { IdSchema, IsoDateSchema, MoneySchema } from './common.js';

/** Los nombres de campo siguen los del API público de Savio (snake_case). */
export const CustomerSchema = z.object({
  customer_id: IdSchema,
  display_name: z.string(),
  legal_name: z.string(),
  tax_id: z.string(),
  credit_days: z.int().nonnegative(),
});
export type Customer = z.infer<typeof CustomerSchema>;

/** PUE: pago en una sola exhibición. PPD: pago en parcialidades o diferido. */
export const PaymentMethodSchema = z.enum(['PUE', 'PPD']);
export type PaymentMethod = z.infer<typeof PaymentMethodSchema>;

export const InvoiceStatusSchema = z.enum(['valid', 'void']);

export const InvoiceSchema = z.object({
  invoice_id: IdSchema,
  customer_id: IdSchema,
  series: z.string(),
  invoice_num: z.string(),
  invoice_date: IsoDateSchema,
  date_due: IsoDateSchema,
  settled_date: IsoDateSchema.nullable(),
  amount_total: MoneySchema,
  amount_paid: MoneySchema,
  amount_remaining: MoneySchema,
  payment_method: PaymentMethodSchema,
  status: InvoiceStatusSchema,
});
export type Invoice = z.infer<typeof InvoiceSchema>;

export const PaymentSchema = z.object({
  payment_id: IdSchema,
  invoice_id: IdSchema,
  payment_date: IsoDateSchema,
  amount: MoneySchema,
});
export type Payment = z.infer<typeof PaymentSchema>;

/** Estado de cobranza derivado de la factura y de la fecha de hoy. */
export const CollectionStatusSchema = z.enum(['paid', 'partial', 'pending', 'overdue']);
export type CollectionStatus = z.infer<typeof CollectionStatusSchema>;
