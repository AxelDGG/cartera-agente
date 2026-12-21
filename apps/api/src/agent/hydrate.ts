import {
  BLOCK_ACCEPTS,
  CATALOG_VERSION,
  KPI_METRICS_BY_KIND,
  findPlaceholders,
  hasLooseDigits,
  type Block,
  type BlockOf,
  type BlockSpec,
  type DataKind,
  type KpiMetric,
  type Surface,
  type SurfaceSpec,
} from '@cartera/contracts';
import { formatMoney, formatPercent, formatValue, type ValueFormat } from './format.js';
import type { StoredResult, TurnStore } from './turn-store.js';

export interface DroppedBlock {
  readonly type: string;
  readonly reason:
    | 'unknown-ref'
    | 'wrong-kind'
    | 'wrong-metric'
    | 'loose-digits'
    | 'bad-placeholder'
    | 'empty-data';
}

export interface HydrationResult {
  readonly surface: Surface;
  readonly dropped: readonly DroppedBlock[];
}

const FALLBACK_TITLE = 'Tu cartera';

/** Campos numéricos que un texto puede citar con `{{ref.campo}}`, y cómo se formatean. */
export const PLACEHOLDER_FIELDS: { [Kind in DataKind]: Record<string, ValueFormat> } = {
  portfolio_summary: {
    total_receivable: 'money',
    total_overdue: 'money',
    due_within_7_days: 'money',
    average_days_to_collect: 'days',
    customers_with_balance: 'count',
    open_invoices: 'count',
  },
  debtor_ranking: {
    total_receivable: 'money',
    top_amount: 'money',
    top_share: 'percent',
    top_overdue: 'money',
  },
  invoice_list: { total_count: 'count', total_remaining: 'money' },
  aging: { total_receivable: 'money' },
  collections_trend: { change_vs_previous_month: 'money' },
  reminder_draft: { amount_total: 'money' },
};

class Drop extends Error {
  constructor(readonly reason: DroppedBlock['reason']) {
    super(reason);
  }
}

function resolve<Kind extends DataKind>(
  store: TurnStore,
  ref: string,
  accepted: readonly Kind[],
): Extract<StoredResult, { kind: Kind }> {
  const stored = store.get(ref);
  if (!stored) throw new Drop('unknown-ref');
  if (!(accepted as readonly DataKind[]).includes(stored.kind)) throw new Drop('wrong-kind');
  return stored as Extract<StoredResult, { kind: Kind }>;
}

/**
 * Regla de dígitos: el planificador no escribe cifras. Un texto con dígitos sueltos se
 * descarta; los marcadores se resuelven con valores del almacén del turno.
 */
function resolveText(text: string, store: TurnStore): string {
  if (hasLooseDigits(text)) throw new Drop('loose-digits');
  let resolved = text;
  for (const placeholder of findPlaceholders(text)) {
    const stored = store.get(placeholder.ref);
    const format = stored ? PLACEHOLDER_FIELDS[stored.kind][placeholder.field] : undefined;
    const value = stored ? (stored.data as Record<string, unknown>)[placeholder.field] : undefined;
    if (!format || typeof value !== 'number') throw new Drop('bad-placeholder');
    // Las diferencias se citan en valor absoluto: quien redacta dice si es más o menos.
    resolved = resolved.replace(placeholder.raw, formatValue(Math.abs(value), format));
  }
  return resolved;
}

function hydrateKpi(stored: StoredResult, metric: KpiMetric): BlockOf<'kpi'> {
  const base = {
    type: 'kpi',
    metric,
    detail: null,
    tone: 'default',
    source: stored.source,
  } as const;

  if (stored.kind === 'portfolio_summary') {
    const data = stored.data;
    switch (metric) {
      case 'total_receivable':
        return { ...base, label: 'Cartera total', value: data.total_receivable, format: 'money' };
      case 'total_overdue':
        return {
          ...base,
          label: 'Vencido',
          value: data.total_overdue,
          format: 'money',
          tone: 'danger',
        };
      case 'due_within_7_days':
        return {
          ...base,
          label: 'Vence en 7 días',
          value: data.due_within_7_days,
          format: 'money',
        };
      case 'average_days_to_collect':
        return {
          ...base,
          label: 'Días promedio de cobro',
          value: data.average_days_to_collect,
          format: 'days',
        };
    }
  }

  if (stored.kind === 'debtor_ranking') {
    const data = stored.data;
    const top = data.rows[0];
    switch (metric) {
      case 'top_share':
        return {
          ...base,
          label: `Concentración de tus ${data.rows.length} mayores deudores`,
          value: data.top_share,
          format: 'percent',
          detail: `${formatMoney(data.top_amount)} de ${formatMoney(data.total_receivable)}`,
        };
      case 'top_debtor':
        if (!top) throw new Drop('empty-data');
        return {
          ...base,
          label: 'Mayor deudor',
          value: top.amount_remaining,
          format: 'money',
          detail: top.display_name,
        };
      case 'top_overdue':
        return {
          ...base,
          label: `Vencido de esos ${data.rows.length} clientes`,
          value: data.top_overdue,
          format: 'money',
          tone: data.top_overdue > 0 ? 'danger' : 'default',
        };
    }
  }

  throw new Drop('wrong-metric');
}

function invoiceTableTitle(args: Record<string, unknown>): string {
  const days = args.due_within_days;
  if (typeof days === 'number') {
    return days === 7 ? 'Facturas que vencen esta semana' : `Facturas que vencen en ${days} días`;
  }
  switch (args.status) {
    case 'overdue':
      return 'Facturas vencidas';
    case 'paid':
      return 'Facturas pagadas';
    case 'partial':
      return 'Facturas con pago parcial';
    case 'pending':
      return 'Facturas por vencer';
    default:
      return 'Facturas con saldo';
  }
}

const MONTH_NAMES = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
] as const;

const monthName = (month: string) => MONTH_NAMES[Number(month.slice(5, 7)) - 1] ?? month;

function hydrateBlock(spec: BlockSpec, store: TurnStore): Block {
  switch (spec.type) {
    case 'text':
      return { type: 'text', text: resolveText(spec.text, store) };

    case 'callout':
      return { type: 'callout', tone: spec.tone, text: resolveText(spec.text, store) };

    case 'kpi': {
      const stored = resolve(store, spec.data_ref, BLOCK_ACCEPTS.kpi);
      const allowed: readonly string[] = KPI_METRICS_BY_KIND[stored.kind];
      if (!allowed.includes(spec.metric)) throw new Drop('wrong-metric');
      return hydrateKpi(stored, spec.metric);
    }

    case 'bar_chart': {
      const { data, source } = resolve(store, spec.data_ref, BLOCK_ACCEPTS.bar_chart);
      const top = data.rows[0];
      if (!top) throw new Drop('empty-data');
      return {
        type: 'bar_chart',
        title: 'Saldo por cliente',
        aria_label: `Barras con el saldo de tus ${data.rows.length} mayores deudores. El mayor es ${top.display_name}, con ${formatMoney(top.amount_remaining)}.`,
        items: data.rows.map((row) => ({ label: row.display_name, value: row.amount_remaining })),
        source,
      };
    }

    case 'line_chart': {
      const { data, source } = resolve(store, spec.data_ref, BLOCK_ACCEPTS.line_chart);
      const last = data.points.at(-1);
      if (!last) throw new Drop('empty-data');
      const direction = data.change_vs_previous_month >= 0 ? 'más' : 'menos';
      return {
        type: 'line_chart',
        title: 'Cobrado y facturado por mes',
        aria_label: `Líneas de lo cobrado y lo facturado en los últimos ${data.points.length} meses. En ${monthName(last.month)} llevas cobrado ${formatMoney(last.amount_collected)}, ${formatMoney(Math.abs(data.change_vs_previous_month))} ${direction} que el mes anterior.`,
        points: data.points,
        source,
      };
    }

    case 'aging_chart': {
      const { data, source } = resolve(store, spec.data_ref, BLOCK_ACCEPTS.aging_chart);
      const current = data.buckets.find((bucket) => bucket.bucket === 'current')?.amount ?? 0;
      const overdueShare = data.total_receivable > 0 ? 1 - current / data.total_receivable : 0;
      return {
        type: 'aging_chart',
        title: 'Antigüedad de saldos',
        aria_label: `Barras con la cartera por días de atraso. ${formatPercent(overdueShare)} de ${formatMoney(data.total_receivable)} está vencido.`,
        buckets: data.buckets,
        source,
      };
    }

    case 'invoice_table': {
      const { data, source } = resolve(store, spec.data_ref, BLOCK_ACCEPTS.invoice_table);
      return {
        type: 'invoice_table',
        title: invoiceTableTitle(source.args),
        rows: data.rows,
        total_count: data.total_count,
        total_remaining: data.total_remaining,
        row_action: spec.row_action,
        source,
      };
    }

    case 'debtor_table': {
      const { data, source } = resolve(store, spec.data_ref, BLOCK_ACCEPTS.debtor_table);
      return { type: 'debtor_table', title: 'Mayores deudores', rows: data.rows, source };
    }

    case 'reminder_draft': {
      const { data, source } = resolve(store, spec.data_ref, BLOCK_ACCEPTS.reminder_draft);
      return { type: 'reminder_draft', draft: data, source };
    }
  }
}

/**
 * Convierte lo que escribió el planificador (`SurfaceSpec`, sin cifras) en lo que recibe el
 * cliente (`Surface`, con datos del repositorio). Lo inválido se descarta y se reporta; nunca
 * se adivina una referencia ni se deja pasar un número que no venga de los datos.
 */
export function hydrateSurface(
  spec: SurfaceSpec,
  store: TurnStore,
  surfaceId: string,
): HydrationResult {
  const blocks: Block[] = [];
  const dropped: DroppedBlock[] = [];

  for (const blockSpec of spec.blocks) {
    try {
      blocks.push(hydrateBlock(blockSpec, store));
    } catch (error) {
      if (!(error instanceof Drop)) throw error;
      dropped.push({ type: blockSpec.type, reason: error.reason });
    }
  }

  return {
    surface: {
      surface_id: surfaceId,
      catalog_version: CATALOG_VERSION,
      title:
        hasLooseDigits(spec.title) || findPlaceholders(spec.title).length > 0
          ? FALLBACK_TITLE
          : spec.title,
      blocks,
    },
    dropped,
  };
}

/**
 * Superficie canónica: si el planificador consultó datos pero no cerró con una superficie
 * válida, el servidor arma la vista por defecto de cada resultado.
 */
export function canonicalSpec(store: TurnStore): SurfaceSpec | null {
  const blocks: BlockSpec[] = [];
  for (const stored of store.all()) {
    const data_ref = stored.ref;
    switch (stored.kind) {
      case 'portfolio_summary':
        for (const metric of KPI_METRICS_BY_KIND.portfolio_summary) {
          blocks.push({ type: 'kpi', data_ref, metric });
        }
        break;
      case 'debtor_ranking':
        blocks.push({ type: 'bar_chart', data_ref }, { type: 'debtor_table', data_ref });
        break;
      case 'invoice_list':
        blocks.push({ type: 'invoice_table', data_ref, row_action: 'prepare-reminder' });
        break;
      case 'aging':
        blocks.push({ type: 'aging_chart', data_ref });
        break;
      case 'collections_trend':
        blocks.push({ type: 'line_chart', data_ref });
        break;
      case 'reminder_draft':
        blocks.push({ type: 'reminder_draft', data_ref });
        break;
    }
  }
  return blocks.length > 0 ? { title: FALLBACK_TITLE, blocks: blocks.slice(0, 8) } : null;
}
