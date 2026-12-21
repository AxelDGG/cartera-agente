import type { Customer, Invoice, ReminderDraft, ReminderTemplate } from '@cartera/contracts';
import { daysBetween } from './dates.js';
import { sumMoney } from './money.js';

const pesos = new Intl.NumberFormat('es-MX', {
  style: 'currency',
  currency: 'MXN',
  minimumFractionDigits: 2,
});

const longDate = new Intl.DateTimeFormat('es-MX', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});

const formatDate = (date: string) => longDate.format(new Date(`${date}T00:00:00Z`));

const folio = (invoice: Invoice) => `${invoice.series}-${invoice.invoice_num}`;

function listFolios(invoices: readonly Invoice[]): string {
  const folios = invoices.map(folio);
  if (folios.length <= 1) return folios.join('');
  return `${folios.slice(0, -1).join(', ')} y ${folios.at(-1)}`;
}

const TEMPLATES: Record<
  ReminderTemplate,
  (input: {
    name: string;
    folios: string;
    total: string;
    due: string;
    days: number;
    many: boolean;
  }) => string
> = {
  friendly: ({ name, folios, total, due, many }) =>
    `Hola, equipo de ${name}. Les escribimos para recordarles que ${
      many ? `las facturas ${folios} suman` : `la factura ${folios} tiene`
    } un saldo de ${total}, con vencimiento desde el ${due}. ¿Nos ayudan a confirmar la fecha de pago? Con gusto les compartimos la liga de pago o los datos para SPEI. Gracias.`,
  firm: ({ name, folios, total, due, days, many }) =>
    `Hola, equipo de ${name}. ${
      many ? `Las facturas ${folios} presentan` : `La factura ${folios} presenta`
    } un saldo vencido de ${total} desde el ${due} (${days} días). Les pedimos regularizar el pago esta semana o indicarnos una fecha compromiso. Quedamos atentos.`,
};

/**
 * Arma el recordatorio a partir de las facturas. Es la única fuente del texto: el borrador que
 * ve la persona y el mensaje "enviado" salen de esta misma función, nunca del modelo ni del cliente.
 */
export function buildReminderDraft(input: {
  customer: Customer;
  invoices: readonly Invoice[];
  template_id: ReminderTemplate;
  today: string;
}): ReminderDraft {
  const { customer, invoices, template_id, today } = input;
  const ordered = [...invoices].sort(
    (a, b) => a.date_due.localeCompare(b.date_due) || a.invoice_id - b.invoice_id,
  );
  const oldest = ordered[0];
  if (!oldest) throw new Error('Un recordatorio necesita al menos una factura.');

  const amountTotal = sumMoney(ordered.map((invoice) => invoice.amount_remaining));
  return {
    customer_id: customer.customer_id,
    customer_display_name: customer.display_name,
    customer_tax_id: customer.tax_id,
    invoice_ids: ordered.map((invoice) => invoice.invoice_id),
    template_id,
    channel: 'whatsapp',
    amount_total: amountTotal,
    oldest_date_due: oldest.date_due,
    message: TEMPLATES[template_id]({
      name: customer.display_name,
      folios: listFolios(ordered),
      total: pesos.format(amountTotal),
      due: formatDate(oldest.date_due),
      days: Math.max(0, daysBetween(oldest.date_due, today)),
      many: ordered.length > 1,
    }),
  };
}
