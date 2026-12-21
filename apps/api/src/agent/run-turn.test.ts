import { describe, expect, it } from 'vitest';
import { SurfaceSchema, type Surface, type SurfaceSpec } from '@cartera/contracts';
import { generateDataset } from '../data/seed.js';
import { sumMoney } from '../domain/money.js';
import {
  ageReceivables,
  collectionsTrend,
  listInvoices,
  overdueInvoicesOf,
  rankDebtors,
  summarize,
} from '../domain/portfolio.js';
import { buildRunTurn, runAndCollect } from '../test/harness.js';
import { formatCount, formatDays, formatMoney, formatPercent } from './format.js';
import type { TurnPlanner } from './planner.js';
import { detectIntent } from './scripted-planner.js';

const TODAY = '2026-12-21';
const dataset = generateDataset(TODAY);

/** Todo número que legítimamente puede salir de la cartera: datos y vistas derivadas. */
function legitimateNumbers(): Set<number> {
  const numbers = new Set<number>();
  const collect = (value: unknown): void => {
    if (typeof value === 'number') numbers.add(value);
    else if (Array.isArray(value)) {
      numbers.add(value.length);
      value.forEach(collect);
    } else if (value && typeof value === 'object') Object.values(value).forEach(collect);
  };
  const ranking = rankDebtors(dataset, TODAY, 5);
  collect(dataset);
  collect(summarize(dataset, TODAY));
  collect(ranking);
  collect(rankDebtors(dataset, TODAY, 3));
  collect(ageReceivables(dataset, TODAY));
  collect(collectionsTrend(dataset, TODAY, 6));
  collect(listInvoices(dataset, TODAY, { status: 'open', due_within_days: 7 }, { limit: 20 }));
  collect(listInvoices(dataset, TODAY, { status: 'overdue' }, { limit: 20 }));
  for (const row of ranking.rows) {
    const overdue = overdueInvoicesOf(dataset, TODAY, row.customer_id);
    numbers.add(sumMoney(overdue.map((invoice) => invoice.amount_remaining)));
  }
  const trend = collectionsTrend(dataset, TODAY, 6);
  numbers.add(Math.abs(trend.change_vs_previous_month));
  return numbers;
}

const AUTHORED_KEYS = new Set(['title', 'label', 'detail', 'aria_label', 'text']);

function surfaceFigures(surface: Surface) {
  const numbers: number[] = [];
  const texts: string[] = [];
  const walk = (value: unknown, key?: string): void => {
    if (typeof value === 'number') numbers.push(value);
    else if (typeof value === 'string') {
      if (key && AUTHORED_KEYS.has(key)) texts.push(value);
    } else if (Array.isArray(value)) value.forEach((item) => walk(item));
    else if (value && typeof value === 'object') {
      // `source.args` son parámetros de la consulta, no cifras de la cartera.
      for (const [childKey, child] of Object.entries(value)) {
        if (childKey !== 'source') walk(child, childKey);
      }
    }
  };
  walk(surface);
  return { numbers, texts };
}

const FLOWS = [
  ['¿Quién me debe más?', ['kpi', 'kpi', 'kpi', 'bar_chart', 'debtor_table']],
  ['¿Qué facturas vencen esta semana?', ['text', 'invoice_table']],
  ['¿Cómo va mi cobranza contra el mes pasado?', ['text', 'line_chart', 'aging_chart']],
  ['Prepárale un recordatorio a mi mayor deudor', ['text', 'reminder_draft']],
] as const;

describe('los cuatro flujos con el guion', () => {
  it.each(FLOWS)('"%s" arma los bloques esperados', async (prompt, blocks) => {
    const { runTurn } = buildRunTurn();
    const { surface, turn } = await runAndCollect(runTurn, prompt);
    expect(SurfaceSchema.safeParse(surface).success).toBe(true);
    expect(surface.blocks.map((block) => block.type)).toEqual(blocks);
    expect(turn).toMatchObject({ mode: 'scripted', fallback_reason: null, dropped_blocks: 0 });
  });

  it('es determinista: misma pregunta, misma superficie', async () => {
    const { runTurn } = buildRunTurn();
    const first = await runAndCollect(runTurn, '¿Quién me debe más?');
    const second = await runAndCollect(runTurn, '¿Quién me debe más?');
    expect(second.surface).toEqual(first.surface);
  });
});

describe('invariante de cifras: ningún número en pantalla sale de otro lado que no sean los datos', () => {
  const legit = legitimateNumbers();
  const tokens = [...legit]
    .flatMap((n) => [formatMoney(n), formatPercent(n), formatDays(n), formatCount(n), String(n)])
    .sort((a, b) => b.length - a.length);

  it.each(FLOWS)('"%s"', async (prompt) => {
    const { runTurn } = buildRunTurn();
    const { surface } = await runAndCollect(runTurn, prompt);
    const { numbers, texts } = surfaceFigures(surface);

    for (const value of numbers) expect(legit.has(value), `número ajeno: ${value}`).toBe(true);

    for (const text of texts) {
      let rest = text;
      for (const token of tokens) rest = rest.split(token).join('');
      expect(/\d/.test(rest), `cifra ajena en: "${text}"`).toBe(false);
    }
  });

  it('el recordatorio cita el saldo vencido real del cliente y sus folios', async () => {
    const { runTurn } = buildRunTurn();
    const { surface } = await runAndCollect(runTurn, 'Prepárale un recordatorio a mi mayor deudor');
    const block = surface.blocks.find((candidate) => candidate.type === 'reminder_draft');
    if (block?.type !== 'reminder_draft') throw new Error('falta el borrador');
    const overdue = overdueInvoicesOf(dataset, TODAY, block.draft.customer_id);
    expect(block.draft.amount_total).toBe(
      sumMoney(overdue.slice(0, 20).map((invoice) => invoice.amount_remaining)),
    );
    expect(block.draft.message).toContain(block.draft.customer_display_name);
    expect(block.draft.message).toContain(`A-${overdue[0]?.invoice_num}`);
  });
});

function plannerReturning(spec: unknown, calls: Array<[string, unknown]> = []): TurnPlanner {
  return {
    mode: 'model',
    async plan(_ctx, _input, tools) {
      for (const [name, input] of calls) await tools.call(name, input);
      return spec as SurfaceSpec;
    },
  };
}

describe('lo que propone un planificador es entrada no confiable', () => {
  it('descarta texto con cifras escritas a mano y lo reporta', async () => {
    const { runTurn } = buildRunTurn({
      planner: plannerReturning(
        {
          title: 'Resumen',
          blocks: [
            { type: 'text', text: 'Te deben $999,999 en total.' },
            { type: 'kpi', data_ref: 'd1', metric: 'total_receivable' },
          ],
        },
        [['get_portfolio_summary', {}]],
      ),
    });
    const { surface, turn } = await runAndCollect(runTurn, 'resumen');
    expect(surface.blocks.map((block) => block.type)).toEqual(['kpi']);
    expect(turn.dropped_blocks).toBe(1);
    expect(JSON.stringify(surface)).not.toContain('999');
  });

  it('descarta referencias inexistentes, tipos incompatibles y métricas ajenas', async () => {
    const { runTurn } = buildRunTurn({
      planner: plannerReturning(
        {
          title: 'Prueba',
          blocks: [
            { type: 'bar_chart', data_ref: 'd9' },
            { type: 'line_chart', data_ref: 'd1' },
            { type: 'kpi', data_ref: 'd1', metric: 'top_share' },
            { type: 'text', text: 'Vencido: {{d1.no_existe}}' },
            { type: 'kpi', data_ref: 'd1', metric: 'total_overdue' },
          ],
        },
        [['get_portfolio_summary', {}]],
      ),
    });
    const { surface, turn } = await runAndCollect(runTurn, 'prueba');
    expect(surface.blocks).toHaveLength(1);
    expect(turn.dropped_blocks).toBe(4);
  });

  it('sustituye un título con cifras por uno neutro', async () => {
    const { runTurn } = buildRunTurn({
      planner: plannerReturning(
        {
          title: 'Te deben 5 millones',
          blocks: [{ type: 'kpi', data_ref: 'd1', metric: 'total_overdue' }],
        },
        [['get_portfolio_summary', {}]],
      ),
    });
    const { surface } = await runAndCollect(runTurn, 'prueba');
    expect(surface.title).toBe('Tu cartera');
  });

  it('arma la superficie canónica si el planificador consultó pero no cerró', async () => {
    const { runTurn } = buildRunTurn({
      planner: plannerReturning(null, [['get_top_debtors', { limit: 5 }]]),
    });
    const { surface } = await runAndCollect(runTurn, 'quien me debe');
    expect(surface.blocks.map((block) => block.type)).toEqual(['bar_chart', 'debtor_table']);
  });

  it('una superficie fuera del catálogo no llega al cliente', async () => {
    const { runTurn } = buildRunTurn({
      planner: plannerReturning({
        title: 'x',
        blocks: [{ type: 'iframe', src: 'https://example.com' }],
      }),
    });
    const { surface } = await runAndCollect(runTurn, 'prueba');
    expect(JSON.stringify(surface)).not.toContain('iframe');
    expect(surface.blocks[0]?.type).toBe('text');
  });

  it('rechaza parámetros inválidos de una herramienta sin ejecutarla', async () => {
    let outcome: unknown;
    const { runTurn } = buildRunTurn({
      planner: {
        mode: 'model',
        async plan(_ctx, _input, tools) {
          outcome = await tools.call('get_top_debtors', { limit: 5000 });
          return null;
        },
      },
    });
    await runAndCollect(runTurn, 'prueba');
    expect(outcome).toMatchObject({ ok: false });
  });
});

describe('caída al guion', () => {
  it('si el planificador principal falla, responde el guion y lo dice', async () => {
    const { createScriptedPlanner } = await import('./scripted-planner.js');
    const { runTurn } = buildRunTurn({
      planner: {
        mode: 'model',
        plan: async () => {
          throw new Error('proveedor caído');
        },
      },
      fallback: createScriptedPlanner(),
    });
    const { surface, turn } = await runAndCollect(runTurn, '¿Quién me debe más?');
    expect(turn).toMatchObject({ mode: 'scripted', fallback_reason: 'provider-unavailable' });
    expect(surface.blocks.length).toBeGreaterThan(0);
  });

  it('si el planificador no termina a tiempo, entra el guion', async () => {
    const { createScriptedPlanner } = await import('./scripted-planner.js');
    const { runTurn } = buildRunTurn({
      timeoutMs: 30,
      planner: {
        mode: 'model',
        plan: (_ctx, _input, _tools, signal) =>
          new Promise((_resolve, reject) => {
            signal.addEventListener('abort', () => reject(new Error('abortado')));
          }),
      },
      fallback: createScriptedPlanner(),
    });
    const { turn } = await runAndCollect(runTurn, '¿Quién me debe más?');
    expect(turn).toMatchObject({ mode: 'scripted', fallback_reason: 'agent-timeout' });
  });
});

describe('intención del guion', () => {
  it.each([
    ['¿Quién me debe más?', 'debtors'],
    ['¿Qué facturas vencen esta semana?', 'due_soon'],
    ['¿Cómo va mi cobranza contra el mes pasado?', 'trend'],
    ['Prepárale un recordatorio a Grupo Punta Brava', 'reminder'],
    ['muéstrame la cartera vencida', 'overdue'],
    ['¿cómo está mi cartera?', 'summary'],
    ['cuéntame un chiste', 'unknown'],
  ])('"%s" → %s', (message, intent) => {
    expect(detectIntent(message)).toBe(intent);
  });
});
