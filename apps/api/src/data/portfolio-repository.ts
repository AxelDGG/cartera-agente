import type {
  Aging,
  CollectionsTrend,
  Customer,
  DebtorRanking,
  Invoice,
  InvoiceList,
  PortfolioSummary,
} from '@cartera/contracts';
import type { RequestContext } from '../context.js';
import {
  ageReceivables,
  collectionsTrend,
  findCustomers,
  listInvoices,
  overdueInvoicesOf,
  rankDebtors,
  summarize,
  type InvoiceFilter,
  type Page,
  type PortfolioDataset,
} from '../domain/portfolio.js';
import { generateDataset } from './seed.js';

/**
 * Puerto de lectura de la cartera. Es asíncrono aunque hoy lea de memoria: un adaptador de
 * Postgres lo implementa con consultas sin tocar a quien lo llama.
 */
export interface PortfolioRepository {
  getSummary(ctx: RequestContext): Promise<PortfolioSummary>;
  rankDebtors(ctx: RequestContext, limit: number): Promise<DebtorRanking>;
  listInvoices(
    ctx: RequestContext,
    filter: InvoiceFilter,
    page: Page,
  ): Promise<InvoiceList | { invalidCursor: true }>;
  getAging(ctx: RequestContext): Promise<Aging>;
  getCollectionsTrend(ctx: RequestContext, months: number): Promise<CollectionsTrend>;
  findCustomers(ctx: RequestContext, query: string): Promise<Customer[]>;
  getCustomer(ctx: RequestContext, customerId: number): Promise<Customer | null>;
  /**
   * Facturas abiertas de un cliente. Con `invoiceIds`, solo esas; las que no existen o no son
   * suyas se ignoran.
   */
  getOpenInvoices(
    ctx: RequestContext,
    customerId: number,
    invoiceIds?: readonly number[],
  ): Promise<Invoice[]>;
  getOverdueInvoices(ctx: RequestContext, customerId: number): Promise<Invoice[]>;
}

/**
 * Adaptador en memoria sobre el generador con semilla. La cartera es función pura de
 * (semilla, hoy), así dos instancias responden lo mismo sin compartir estado.
 */
export function createMemoryPortfolioRepository(seed?: number): PortfolioRepository {
  const cache = new Map<string, PortfolioDataset>();

  function datasetFor(ctx: RequestContext): PortfolioDataset {
    let dataset = cache.get(ctx.today);
    if (!dataset) {
      dataset = generateDataset(ctx.today, seed);
      cache.clear(); // solo se conserva el día en curso
      cache.set(ctx.today, dataset);
    }
    return dataset;
  }

  return {
    getSummary: async (ctx) => summarize(datasetFor(ctx), ctx.today),
    rankDebtors: async (ctx, limit) => rankDebtors(datasetFor(ctx), ctx.today, limit),
    listInvoices: async (ctx, filter, page) =>
      listInvoices(datasetFor(ctx), ctx.today, filter, page),
    getAging: async (ctx) => ageReceivables(datasetFor(ctx), ctx.today),
    getCollectionsTrend: async (ctx, months) =>
      collectionsTrend(datasetFor(ctx), ctx.today, months),
    findCustomers: async (ctx, query) => findCustomers(datasetFor(ctx), query),
    getCustomer: async (ctx, customerId) =>
      datasetFor(ctx).customers.find((customer) => customer.customer_id === customerId) ?? null,
    getOpenInvoices: async (ctx, customerId, invoiceIds) => {
      const wanted = invoiceIds ? new Set(invoiceIds) : null;
      return datasetFor(ctx).invoices.filter(
        (invoice) =>
          invoice.customer_id === customerId &&
          (wanted === null || wanted.has(invoice.invoice_id)) &&
          invoice.status === 'valid' &&
          invoice.amount_remaining > 0,
      );
    },
    getOverdueInvoices: async (ctx, customerId) =>
      overdueInvoicesOf(datasetFor(ctx), ctx.today, customerId),
  };
}
