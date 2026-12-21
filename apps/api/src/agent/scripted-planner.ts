import type { BlockSpec, SurfaceSpec } from '@cartera/contracts';
import type { ToolCaller } from './planner.js';
import type { TurnPlanner } from './planner.js';

/**
 * Planificador por guion: reglas por intención, sin modelo. Es la demo asegurada y el respaldo
 * cuando el modelo falla o no hay llave. No finge ser un modelo: usa las mismas herramientas
 * y la misma hidratación, así sus cifras también salen del repositorio.
 */

type Intent = 'reminder' | 'due_soon' | 'overdue' | 'debtors' | 'trend' | 'summary' | 'unknown';

const normalize = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();

const RULES: ReadonlyArray<readonly [Intent, RegExp]> = [
  ['reminder', /recordatorio|recuerd|cobrale|avisale|escribele|mensaje/],
  ['due_soon', /vencen|vence |por vencer|esta semana|proxim/],
  ['overdue', /vencid|atrasad|moros/],
  ['debtors', /quien|debe|deudor|mayores|concentra/],
  ['trend', /cobranza|cobrado|cobre|mes pasado|tendencia|como voy|como va/],
  ['summary', /cartera|resumen|como estoy|panorama/],
];

export function detectIntent(message: string): Intent {
  const text = normalize(message);
  return RULES.find(([, pattern]) => pattern.test(text))?.[0] ?? 'unknown';
}

const UNKNOWN: SurfaceSpec = {
  title: 'No pude interpretar la pregunta',
  blocks: [
    {
      type: 'text',
      text: 'Prueba con una de las sugerencias, o pregunta por tu cartera, tus deudores, lo que vence esta semana o tu cobranza del mes.',
    },
  ],
};

/** Llama una herramienta que deja un resultado ligable y devuelve su referencia. */
async function ref(tools: ToolCaller, name: string, input: unknown): Promise<string | null> {
  const outcome = await tools.call(name, input);
  return outcome.ok ? outcome.ref : null;
}

function compact(blocks: Array<BlockSpec | null>): BlockSpec[] {
  return blocks.filter((block): block is BlockSpec => block !== null);
}

async function planReminder(message: string, tools: ToolCaller): Promise<SurfaceSpec> {
  const text = normalize(message);
  let customerId: number | null = null;

  // "…a Grupo Punta Brava": busca al cliente por lo que sigue a la última " a ".
  const named = text.split(/\sa\s/).at(-1)?.trim();
  if (named && !/mayor deudor|quien mas debe/.test(text)) {
    const found = await tools.call('find_customer', { query: named.slice(0, 80) });
    if (found.ok && found.result.kind === 'customer_matches') {
      customerId = found.result.data[0]?.customer_id ?? null;
    }
  }

  if (customerId === null) {
    const ranking = await tools.call('get_top_debtors', { limit: 3 });
    if (ranking.ok && ranking.result.kind === 'debtor_ranking') {
      const withOverdue = ranking.result.data.rows.find((row) => row.amount_overdue > 0);
      customerId = (withOverdue ?? ranking.result.data.rows[0])?.customer_id ?? null;
    }
  }
  if (customerId === null) return UNKNOWN;

  const template_id = /firme|urgente|serio|ultim/.test(text) ? 'firm' : 'friendly';
  const draft = await ref(tools, 'draft_reminder', { customer_id: customerId, template_id });
  if (!draft) {
    return {
      title: 'No hay nada que recordar',
      blocks: [{ type: 'text', text: 'Ese cliente no tiene saldo pendiente.' }],
    };
  }
  return {
    title: 'Recordatorio listo para tu aprobación',
    blocks: [
      {
        type: 'text',
        text: `Preparé el mensaje por {{${draft}.amount_total}}. Nada se envía hasta que lo apruebes.`,
      },
      { type: 'reminder_draft', data_ref: draft },
    ],
  };
}

export function createScriptedPlanner(): TurnPlanner {
  return {
    mode: 'scripted',
    async plan(_ctx, input, tools) {
      switch (detectIntent(input.message)) {
        case 'reminder':
          return planReminder(input.message, tools);

        case 'due_soon': {
          const list = await ref(tools, 'list_invoices', {
            status: 'open',
            due_within_days: 7,
            customer_id: null,
          });
          if (!list) return UNKNOWN;
          return {
            title: 'Lo que vence esta semana',
            blocks: [
              {
                type: 'text',
                text: `Tienes {{${list}.total_count}} facturas por {{${list}.total_remaining}} que vencen en los próximos siete días.`,
              },
              { type: 'invoice_table', data_ref: list, row_action: 'prepare-reminder' },
            ],
          };
        }

        case 'overdue': {
          const [list, aging] = await Promise.all([
            ref(tools, 'list_invoices', {
              status: 'overdue',
              due_within_days: null,
              customer_id: null,
            }),
            ref(tools, 'get_aging', {}),
          ]);
          if (!list) return UNKNOWN;
          return {
            title: 'Tu cartera vencida',
            blocks: compact([
              {
                type: 'text',
                text: `Tienes {{${list}.total_count}} facturas vencidas por {{${list}.total_remaining}}.`,
              },
              aging ? { type: 'aging_chart', data_ref: aging } : null,
              { type: 'invoice_table', data_ref: list, row_action: 'prepare-reminder' },
            ]),
          };
        }

        case 'debtors': {
          const ranking = await ref(tools, 'get_top_debtors', { limit: 5 });
          if (!ranking) return UNKNOWN;
          return {
            title: 'Quién te debe más',
            blocks: [
              { type: 'kpi', data_ref: ranking, metric: 'top_share' },
              { type: 'kpi', data_ref: ranking, metric: 'top_debtor' },
              { type: 'kpi', data_ref: ranking, metric: 'top_overdue' },
              { type: 'bar_chart', data_ref: ranking },
              { type: 'debtor_table', data_ref: ranking },
            ],
          };
        }

        case 'trend': {
          const [trendCall, aging] = await Promise.all([
            tools.call('get_collections_trend', { months: 6 }),
            ref(tools, 'get_aging', {}),
          ]);
          if (!trendCall.ok || trendCall.result.kind !== 'collections_trend' || !trendCall.ref) {
            return UNKNOWN;
          }
          const trend = trendCall.ref;
          const direction = trendCall.result.data.change_vs_previous_month >= 0 ? 'más' : 'menos';
          return {
            title: 'Cómo va tu cobranza',
            blocks: compact([
              {
                type: 'text',
                text: `Este mes llevas cobrado {{${trend}.change_vs_previous_month}} ${direction} que el mes anterior. El mes en curso aún no termina, así que la comparación es parcial.`,
              },
              { type: 'line_chart', data_ref: trend },
              aging ? { type: 'aging_chart', data_ref: aging } : null,
            ]),
          };
        }

        case 'summary': {
          const [summary, aging] = await Promise.all([
            ref(tools, 'get_portfolio_summary', {}),
            ref(tools, 'get_aging', {}),
          ]);
          if (!summary) return UNKNOWN;
          return {
            title: 'Tu cartera hoy',
            blocks: compact([
              { type: 'kpi', data_ref: summary, metric: 'total_receivable' },
              { type: 'kpi', data_ref: summary, metric: 'total_overdue' },
              { type: 'kpi', data_ref: summary, metric: 'due_within_7_days' },
              { type: 'kpi', data_ref: summary, metric: 'average_days_to_collect' },
              aging ? { type: 'aging_chart', data_ref: aging } : null,
            ]),
          };
        }

        case 'unknown':
          return UNKNOWN;
      }
    },
  };
}
