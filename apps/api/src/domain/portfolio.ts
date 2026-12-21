import {
  AGING_BUCKETS,
  type Aging,
  type CollectionStatus,
  type CollectionsTrend,
  type Customer,
  type DebtorRanking,
  type DebtorRow,
  type Invoice,
  type InvoiceList,
  type InvoiceRow,
  type Payment,
  type PortfolioSummary,
} from '@cartera/contracts';
import { addDays, daysBetween, lastMonths, monthOf } from './dates.js';
import { share, subtractMoney, sumMoney } from './money.js';

/** Cartera de una empresa. Las funciones de este módulo son puras: datos y "hoy" entran, vistas salen. */
export interface PortfolioDataset {
  readonly customers: readonly Customer[];
  readonly invoices: readonly Invoice[];
  readonly payments: readonly Payment[];
}

export type InvoiceStatusFilter = 'open' | CollectionStatus;

export interface InvoiceFilter {
  readonly status: InvoiceStatusFilter;
  readonly due_within_days?: number | undefined;
  readonly customer_id?: number | undefined;
}

export interface Page {
  readonly limit: number;
  readonly cursor?: string | undefined;
}

export function collectionStatus(invoice: Invoice, today: string): CollectionStatus {
  if (invoice.amount_remaining <= 0) return 'paid';
  if (invoice.date_due < today) return 'overdue';
  return invoice.amount_paid > 0 ? 'partial' : 'pending';
}

const isOpen = (invoice: Invoice) => invoice.status === 'valid' && invoice.amount_remaining > 0;
const isOverdue = (invoice: Invoice, today: string) => isOpen(invoice) && invoice.date_due < today;

function customerIndex(dataset: PortfolioDataset): Map<number, Customer> {
  return new Map(dataset.customers.map((customer) => [customer.customer_id, customer]));
}

export function toInvoiceRow(invoice: Invoice, customer: Customer, today: string): InvoiceRow {
  return {
    invoice_id: invoice.invoice_id,
    customer_id: invoice.customer_id,
    customer_display_name: customer.display_name,
    customer_tax_id: customer.tax_id,
    series: invoice.series,
    invoice_num: invoice.invoice_num,
    invoice_date: invoice.invoice_date,
    date_due: invoice.date_due,
    amount_total: invoice.amount_total,
    amount_remaining: invoice.amount_remaining,
    payment_method: invoice.payment_method,
    collection_status: collectionStatus(invoice, today),
    days_until_due: daysBetween(today, invoice.date_due),
  };
}

export function summarize(dataset: PortfolioDataset, today: string): PortfolioSummary {
  const open = dataset.invoices.filter(isOpen);
  const weekAhead = addDays(today, 7);
  const settledRecently = dataset.invoices.filter(
    (invoice) =>
      invoice.status === 'valid' &&
      invoice.settled_date !== null &&
      invoice.settled_date >= addDays(today, -90),
  );
  const daysToCollect = settledRecently.map((invoice) =>
    daysBetween(invoice.invoice_date, invoice.settled_date as string),
  );
  const average =
    daysToCollect.length === 0
      ? 0
      : Math.round(
          (daysToCollect.reduce((total, days) => total + days, 0) / daysToCollect.length) * 10,
        ) / 10;

  return {
    as_of: today,
    currency: 'MXN',
    total_receivable: sumMoney(open.map((invoice) => invoice.amount_remaining)),
    total_overdue: sumMoney(
      open.filter((invoice) => invoice.date_due < today).map((invoice) => invoice.amount_remaining),
    ),
    due_within_7_days: sumMoney(
      open
        .filter((invoice) => invoice.date_due >= today && invoice.date_due <= weekAhead)
        .map((invoice) => invoice.amount_remaining),
    ),
    average_days_to_collect: average,
    customers_with_balance: new Set(open.map((invoice) => invoice.customer_id)).size,
    open_invoices: open.length,
  };
}

/** Deudores ordenados por saldo, del mayor al menor; los empates se resuelven por id. */
export function rankDebtors(
  dataset: PortfolioDataset,
  today: string,
  limit: number,
): DebtorRanking {
  const customers = customerIndex(dataset);
  const byCustomer = new Map<number, Invoice[]>();
  for (const invoice of dataset.invoices) {
    if (!isOpen(invoice)) continue;
    const list = byCustomer.get(invoice.customer_id) ?? [];
    list.push(invoice);
    byCustomer.set(invoice.customer_id, list);
  }

  const rows: DebtorRow[] = [];
  for (const [customerId, invoices] of byCustomer) {
    const customer = customers.get(customerId);
    if (!customer) continue;
    const overdue = invoices.filter((invoice) => invoice.date_due < today);
    rows.push({
      customer_id: customerId,
      display_name: customer.display_name,
      tax_id: customer.tax_id,
      amount_remaining: sumMoney(invoices.map((invoice) => invoice.amount_remaining)),
      amount_overdue: sumMoney(overdue.map((invoice) => invoice.amount_remaining)),
      oldest_days_overdue: Math.max(
        0,
        ...overdue.map((invoice) => daysBetween(invoice.date_due, today)),
      ),
      open_invoices: invoices.length,
    });
  }
  rows.sort((a, b) => b.amount_remaining - a.amount_remaining || a.customer_id - b.customer_id);

  const top = rows.slice(0, limit);
  const totalReceivable = sumMoney(rows.map((row) => row.amount_remaining));
  const topAmount = sumMoney(top.map((row) => row.amount_remaining));
  return {
    as_of: today,
    rows: top,
    total_receivable: totalReceivable,
    top_amount: topAmount,
    top_share: share(topAmount, totalReceivable),
    top_overdue: sumMoney(top.map((row) => row.amount_overdue)),
  };
}

function matchesFilter(invoice: Invoice, today: string, filter: InvoiceFilter): boolean {
  if (invoice.status !== 'valid') return false;
  if (filter.customer_id !== undefined && invoice.customer_id !== filter.customer_id) return false;
  const status = collectionStatus(invoice, today);
  if (filter.status === 'open' ? status === 'paid' : status !== filter.status) return false;
  if (filter.due_within_days !== undefined) {
    const limit = addDays(today, filter.due_within_days);
    if (invoice.date_due < today || invoice.date_due > limit) return false;
  }
  return true;
}

/** Cursor opaco sobre un orden total estable: (`date_due`, `invoice_id`). */
function encodeCursor(invoice: Invoice): string {
  return Buffer.from(`${invoice.date_due}|${invoice.invoice_id}`).toString('base64url');
}

function decodeCursor(cursor: string): { date_due: string; invoice_id: number } | null {
  const [dateDue, id] = Buffer.from(cursor, 'base64url').toString('utf8').split('|');
  const invoiceId = Number(id);
  if (!dateDue || !/^\d{4}-\d{2}-\d{2}$/.test(dateDue) || !Number.isInteger(invoiceId)) return null;
  return { date_due: dateDue, invoice_id: invoiceId };
}

export function listInvoices(
  dataset: PortfolioDataset,
  today: string,
  filter: InvoiceFilter,
  page: Page,
): InvoiceList | { invalidCursor: true } {
  const customers = customerIndex(dataset);
  const matching = dataset.invoices
    .filter((invoice) => matchesFilter(invoice, today, filter))
    .sort((a, b) => a.date_due.localeCompare(b.date_due) || a.invoice_id - b.invoice_id);

  let start = 0;
  if (page.cursor !== undefined) {
    const after = decodeCursor(page.cursor);
    if (!after) return { invalidCursor: true };
    start = matching.findIndex(
      (invoice) =>
        invoice.date_due > after.date_due ||
        (invoice.date_due === after.date_due && invoice.invoice_id > after.invoice_id),
    );
    if (start === -1) start = matching.length;
  }

  const slice = matching.slice(start, start + page.limit);
  const last = slice.at(-1);
  const hasMore = start + page.limit < matching.length;
  return {
    as_of: today,
    rows: slice.flatMap((invoice) => {
      const customer = customers.get(invoice.customer_id);
      return customer ? [toInvoiceRow(invoice, customer, today)] : [];
    }),
    total_count: matching.length,
    total_remaining: sumMoney(matching.map((invoice) => invoice.amount_remaining)),
    nextCursor: hasMore && last ? encodeCursor(last) : null,
  };
}

function bucketOf(daysOverdue: number): (typeof AGING_BUCKETS)[number] {
  if (daysOverdue <= 0) return 'current';
  if (daysOverdue <= 30) return '1-30';
  if (daysOverdue <= 60) return '31-60';
  if (daysOverdue <= 90) return '61-90';
  return '90+';
}

/** Antigüedad de saldos. Los tramos siempre suman la cartera total. */
export function ageReceivables(dataset: PortfolioDataset, today: string): Aging {
  const open = dataset.invoices.filter(isOpen);
  const buckets = AGING_BUCKETS.map((bucket) => {
    const invoices = open.filter(
      (invoice) => bucketOf(daysBetween(invoice.date_due, today)) === bucket,
    );
    return {
      bucket,
      amount: sumMoney(invoices.map((invoice) => invoice.amount_remaining)),
      invoices: invoices.length,
    };
  });
  return {
    as_of: today,
    buckets,
    total_receivable: sumMoney(open.map((invoice) => invoice.amount_remaining)),
  };
}

export function collectionsTrend(
  dataset: PortfolioDataset,
  today: string,
  months: number,
): CollectionsTrend {
  const points = lastMonths(today, months).map((month) => ({
    month,
    amount_collected: sumMoney(
      dataset.payments
        .filter((payment) => monthOf(payment.payment_date) === month)
        .map((payment) => payment.amount),
    ),
    amount_invoiced: sumMoney(
      dataset.invoices
        .filter((invoice) => invoice.status === 'valid' && monthOf(invoice.invoice_date) === month)
        .map((invoice) => invoice.amount_total),
    ),
  }));
  const current = points.at(-1)?.amount_collected ?? 0;
  const previous = points.at(-2)?.amount_collected ?? 0;
  return { as_of: today, points, change_vs_previous_month: subtractMoney(current, previous) };
}

/** Facturas vencidas de un cliente, de la más antigua a la más reciente. */
export function overdueInvoicesOf(
  dataset: PortfolioDataset,
  today: string,
  customerId: number,
): Invoice[] {
  return dataset.invoices
    .filter((invoice) => invoice.customer_id === customerId && isOverdue(invoice, today))
    .sort((a, b) => a.date_due.localeCompare(b.date_due) || a.invoice_id - b.invoice_id);
}

/** Búsqueda de cliente por nombre, sin distinguir acentos ni mayúsculas. */
export function findCustomers(dataset: PortfolioDataset, query: string, limit = 5): Customer[] {
  const normalize = (text: string) =>
    text
      .normalize('NFD')
      .replace(/\p{Diacritic}/gu, '')
      .toLowerCase()
      .trim();
  const needle = normalize(query);
  if (!needle) return [];
  return dataset.customers
    .filter(
      (customer) =>
        normalize(customer.display_name).includes(needle) ||
        normalize(customer.legal_name).includes(needle),
    )
    .slice(0, limit);
}
