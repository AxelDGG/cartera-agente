import { z } from 'zod';
import { LIST_LIMITS, REMINDER_TEMPLATES } from '@cartera/contracts';
import { buildReminderDraft } from '../domain/reminder.js';
import { ToolError, defineTool, type ToolDefinition, type ToolResult } from './types.js';

const MAX_REMINDER_INVOICES = 20;

/** Tabla compacta para el modelo: suficientes filas para razonar, no la lista completa. */
const PREVIEW_ROWS = 5;

const getPortfolioSummary = defineTool({
  name: 'get_portfolio_summary',
  kind: 'read',
  description:
    'Resumen de la cartera a hoy: total por cobrar, vencido, lo que vence en 7 días y días promedio de cobro.',
  statusLabel: 'Revisando tu cartera',
  inputSchema: z.strictObject({}),
  execute: async ({ ctx, repo }) => ({
    kind: 'portfolio_summary',
    data: await repo.getSummary(ctx),
  }),
  summarize: (result) => result.data,
});

const getTopDebtors = defineTool({
  name: 'get_top_debtors',
  kind: 'read',
  description:
    'Clientes con mayor saldo pendiente, del mayor al menor, con su saldo vencido y qué parte de la cartera concentran.',
  statusLabel: 'Buscando a tus mayores deudores',
  inputSchema: z.strictObject({
    limit: z.int().min(3).max(10).describe('Cuántos clientes traer. Usa 5 si no se indica.'),
  }),
  execute: async ({ ctx, repo }, input) => ({
    kind: 'debtor_ranking',
    data: await repo.rankDebtors(ctx, input.limit),
  }),
  summarize: (result) => result.data,
});

const listInvoices = defineTool({
  name: 'list_invoices',
  kind: 'read',
  description:
    'Facturas filtradas por estado de cobranza, por ventana de vencimiento o por cliente. Para "vencen esta semana" usa status "open" y due_within_days 7.',
  statusLabel: 'Buscando facturas',
  inputSchema: z.strictObject({
    status: z
      .enum(['open', 'overdue', 'pending', 'partial', 'paid'])
      .describe('"open" son todas las que tienen saldo; "overdue" las ya vencidas.'),
    due_within_days: z
      .int()
      .min(0)
      .max(365)
      .nullable()
      .describe('Solo las que vencen de hoy a N días. null para no filtrar por vencimiento.'),
    customer_id: z.int().positive().nullable().describe('Solo las de un cliente. null para todos.'),
  }),
  execute: async ({ ctx, repo }, input) => {
    const list = await repo.listInvoices(
      ctx,
      {
        status: input.status,
        due_within_days: input.due_within_days ?? undefined,
        customer_id: input.customer_id ?? undefined,
      },
      { limit: LIST_LIMITS[1] },
    );
    if ('invalidCursor' in list) throw new ToolError('No se pudo leer la lista de facturas.');
    return { kind: 'invoice_list', data: list };
  },
  summarize: (result) => {
    if (result.kind !== 'invoice_list') return result.data;
    const { rows, ...totals } = result.data;
    return {
      ...totals,
      first_rows: rows.slice(0, PREVIEW_ROWS).map((row) => ({
        customer_id: row.customer_id,
        customer: row.customer_display_name,
        folio: `${row.series}-${row.invoice_num}`,
        date_due: row.date_due,
        amount_remaining: row.amount_remaining,
        collection_status: row.collection_status,
      })),
    };
  },
});

const getAging = defineTool({
  name: 'get_aging',
  kind: 'read',
  description:
    'Antigüedad de saldos: cartera por tramos de días de atraso (al corriente, 1-30, 31-60, 61-90, más de 90).',
  statusLabel: 'Calculando la antigüedad de saldos',
  inputSchema: z.strictObject({}),
  execute: async ({ ctx, repo }) => ({ kind: 'aging', data: await repo.getAging(ctx) }),
  summarize: (result) => result.data,
});

const getCollectionsTrend = defineTool({
  name: 'get_collections_trend',
  kind: 'read',
  description: 'Cobrado y facturado por mes, y el cambio del mes en curso contra el anterior.',
  statusLabel: 'Revisando cobros',
  inputSchema: z.strictObject({
    months: z.int().min(3).max(12).describe('Cuántos meses traer. Usa 6 si no se indica.'),
  }),
  execute: async ({ ctx, repo }, input) => ({
    kind: 'collections_trend',
    data: await repo.getCollectionsTrend(ctx, input.months),
  }),
  summarize: (result) =>
    result.kind === 'collections_trend'
      ? {
          ...result.data,
          // El marcador de la diferencia se pinta en valor absoluto; el sentido va aparte.
          direction_vs_previous_month: result.data.change_vs_previous_month >= 0 ? 'up' : 'down',
          current_month_is_partial: true,
        }
      : result.data,
});

const findCustomer = defineTool({
  name: 'find_customer',
  kind: 'read',
  description:
    'Busca clientes por nombre y devuelve su customer_id. Úsala antes de filtrar por cliente.',
  statusLabel: 'Buscando al cliente',
  inputSchema: z.strictObject({
    query: z.string().min(2).max(80).describe('Nombre o parte del nombre del cliente.'),
  }),
  execute: async ({ ctx, repo }, input) => ({
    kind: 'customer_matches',
    data: await repo.findCustomers(ctx, input.query),
  }),
  summarize: (result) =>
    result.kind === 'customer_matches'
      ? result.data.map((customer) => ({
          customer_id: customer.customer_id,
          display_name: customer.display_name,
        }))
      : result.data,
});

const draftReminder = defineTool({
  name: 'draft_reminder',
  kind: 'prepare',
  description:
    'Prepara un borrador de recordatorio de pago por WhatsApp para un cliente. No lo envía: la persona lo aprueba después. El texto y los montos los arma el servidor.',
  statusLabel: 'Preparando el recordatorio',
  inputSchema: z.strictObject({
    customer_id: z.int().positive(),
    template_id: z
      .enum(REMINDER_TEMPLATES)
      .describe('"friendly" para un recordatorio amable; "firm" para saldo vencido hace tiempo.'),
  }),
  execute: async ({ ctx, repo }, input) => {
    const customer = await repo.getCustomer(ctx, input.customer_id);
    if (!customer) throw new ToolError('No existe un cliente con ese customer_id.');

    // Primero lo vencido; si no hay, lo que está por vencer.
    let invoices = await repo.getOverdueInvoices(ctx, input.customer_id);
    if (invoices.length === 0) {
      invoices = (await repo.getOpenInvoices(ctx, input.customer_id)).sort((a, b) =>
        a.date_due.localeCompare(b.date_due),
      );
    }
    if (invoices.length === 0) throw new ToolError('Ese cliente no tiene saldo pendiente.');

    return {
      kind: 'reminder_draft',
      data: buildReminderDraft({
        customer,
        invoices: invoices.slice(0, MAX_REMINDER_INVOICES),
        template_id: input.template_id,
        today: ctx.today,
      }),
    };
  },
  summarize: (result) => {
    if (result.kind !== 'reminder_draft') return result.data;
    const { message: _message, ...draft } = result.data;
    return draft;
  },
});

export const TOOLS = [
  getPortfolioSummary,
  getTopDebtors,
  listInvoices,
  getAging,
  getCollectionsTrend,
  findCustomer,
  draftReminder,
] as const satisfies readonly ToolDefinition[];

export type ToolName = (typeof TOOLS)[number]['name'];

export type ToolRegistry = ReadonlyMap<string, ToolDefinition>;

export function createToolRegistry(tools: readonly ToolDefinition[] = TOOLS): ToolRegistry {
  return new Map(tools.map((tool) => [tool.name, tool]));
}

export type { ToolResult };
