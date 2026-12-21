import { describe, expect, it } from 'vitest';
import {
  AgingSchema,
  CollectionsTrendSchema,
  DebtorRankingSchema,
  InvoiceListSchema,
  PortfolioSummarySchema,
} from '@cartera/contracts';
import { generateDataset } from '../data/seed.js';
import { sumMoney } from './money.js';
import {
  ageReceivables,
  collectionsTrend,
  findCustomers,
  listInvoices,
  rankDebtors,
  summarize,
} from './portfolio.js';

const TODAY = '2026-12-21';
const dataset = generateDataset(TODAY);

describe('generador de cartera', () => {
  it('es determinista: misma semilla y mismo día, mismos datos', () => {
    expect(generateDataset(TODAY)).toEqual(dataset);
  });

  it('cambia con la semilla', () => {
    expect(generateDataset(TODAY, 7).invoices[0]).not.toEqual(dataset.invoices[0]);
  });

  it('cada factura cumple saldo = total − pagado, nunca negativo', () => {
    expect(dataset.invoices.length).toBeGreaterThan(400);
    for (const invoice of dataset.invoices) {
      expect(invoice.amount_remaining).toBeGreaterThanOrEqual(0);
      expect(sumMoney([invoice.amount_paid, invoice.amount_remaining])).toBe(invoice.amount_total);
    }
  });

  it('los pagos de cada factura suman lo pagado', () => {
    for (const invoice of dataset.invoices.slice(0, 150)) {
      const paid = sumMoney(
        dataset.payments
          .filter((payment) => payment.invoice_id === invoice.invoice_id)
          .map((payment) => payment.amount),
      );
      expect(paid).toBe(invoice.amount_paid);
    }
  });

  it('tiene nombres de cliente únicos y cartera vencida y por vencer', () => {
    const names = dataset.customers.map((customer) => customer.display_name);
    expect(new Set(names).size).toBe(names.length);
    const summary = summarize(dataset, TODAY);
    expect(summary.total_overdue).toBeGreaterThan(0);
    expect(summary.due_within_7_days).toBeGreaterThan(0);
  });
});

describe('vistas de la cartera', () => {
  it('el resumen cumple el contrato y el vencido no supera la cartera', () => {
    const summary = PortfolioSummarySchema.parse(summarize(dataset, TODAY));
    expect(summary.total_overdue).toBeLessThanOrEqual(summary.total_receivable);
    expect(summary.average_days_to_collect).toBeGreaterThan(0);
  });

  it('los tramos de antigüedad suman la cartera total', () => {
    const aging = AgingSchema.parse(ageReceivables(dataset, TODAY));
    expect(sumMoney(aging.buckets.map((bucket) => bucket.amount))).toBe(aging.total_receivable);
    expect(aging.total_receivable).toBe(summarize(dataset, TODAY).total_receivable);
  });

  it('el ranking va de mayor a menor y su concentración es coherente', () => {
    const ranking = DebtorRankingSchema.parse(rankDebtors(dataset, TODAY, 5));
    expect(ranking.rows).toHaveLength(5);
    const amounts = ranking.rows.map((row) => row.amount_remaining);
    expect([...amounts].sort((a, b) => b - a)).toEqual(amounts);
    expect(ranking.top_amount).toBe(sumMoney(amounts));
    expect(ranking.top_share).toBeGreaterThan(0);
    expect(ranking.top_share).toBeLessThanOrEqual(1);
    expect(ranking.total_receivable).toBe(summarize(dataset, TODAY).total_receivable);
  });

  it('la tendencia de cobranza cubre los meses pedidos, del más antiguo al actual', () => {
    const trend = CollectionsTrendSchema.parse(collectionsTrend(dataset, TODAY, 6));
    expect(trend.points.map((point) => point.month)).toEqual([
      '2026-07',
      '2026-08',
      '2026-09',
      '2026-10',
      '2026-11',
      '2026-12',
    ]);
  });
});

describe('listado de facturas', () => {
  it('"vencen en 7 días" solo trae facturas abiertas dentro de la ventana', () => {
    const list = listInvoices(
      dataset,
      TODAY,
      { status: 'open', due_within_days: 7 },
      { limit: 100 },
    );
    if ('invalidCursor' in list) throw new Error('cursor inválido');
    const parsed = InvoiceListSchema.parse(list);
    expect(parsed.rows.length).toBeGreaterThan(0);
    for (const row of parsed.rows) {
      expect(row.days_until_due).toBeGreaterThanOrEqual(0);
      expect(row.days_until_due).toBeLessThanOrEqual(7);
      expect(row.amount_remaining).toBeGreaterThan(0);
    }
    expect(parsed.total_remaining).toBe(summarize(dataset, TODAY).due_within_7_days);
  });

  it('pagina por cursor sin repetir ni saltar facturas', () => {
    const seen: number[] = [];
    let cursor: string | undefined;
    for (let guard = 0; guard < 200; guard += 1) {
      const page = listInvoices(dataset, TODAY, { status: 'overdue' }, { limit: 10, cursor });
      if ('invalidCursor' in page) throw new Error('cursor inválido');
      seen.push(...page.rows.map((row) => row.invoice_id));
      if (page.nextCursor === null) {
        expect(seen).toHaveLength(page.total_count);
        break;
      }
      cursor = page.nextCursor;
    }
    expect(new Set(seen).size).toBe(seen.length);
  });

  it('rechaza un cursor que no es suyo', () => {
    expect(listInvoices(dataset, TODAY, { status: 'open' }, { limit: 10, cursor: '!!!' })).toEqual({
      invalidCursor: true,
    });
  });
});

describe('búsqueda de clientes', () => {
  it('no distingue acentos ni mayúsculas', () => {
    const target = dataset.customers.find((customer) => customer.display_name.includes('Río'));
    expect(target).toBeDefined();
    expect(findCustomers(dataset, 'rio ancho').map((customer) => customer.customer_id)).toContain(
      target?.customer_id,
    );
  });
});
