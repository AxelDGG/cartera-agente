import { describe, expect, it } from 'vitest';
import {
  NARRATION_LIMITS,
  NarrationSchema,
  hasLooseDigits,
  type NarratableBlock,
  type Source,
} from '@cartera/contracts';
import { createMemoryPortfolioRepository } from '../data/portfolio-repository.js';
import { testContext } from '../test/harness.js';
import { createToolRegistry } from '../tools/registry.js';
import { NarrationError, createNarrate, loadSources } from './narration.js';

const deps = { repo: createMemoryPortfolioRepository(), tools: createToolRegistry() };
const narrate = createNarrate(deps);

const SOURCES: Array<{ type: NarratableBlock; source: Source }> = [
  { type: 'kpi', source: { tool: 'get_portfolio_summary', args: {} } },
  { type: 'bar_chart', source: { tool: 'get_top_debtors', args: { limit: 5 } } },
  {
    type: 'invoice_table',
    source: {
      tool: 'list_invoices',
      args: { status: 'open', due_within_days: 7, customer_id: null },
    },
  },
  { type: 'aging_chart', source: { tool: 'get_aging', args: {} } },
  { type: 'line_chart', source: { tool: 'get_collections_trend', args: { months: 6 } } },
];

describe('narración canónica', () => {
  it.each(SOURCES)(
    'explica $source.tool con el contrato y sin dígitos al hablar',
    async (block) => {
      const narration = NarrationSchema.parse(await narrate(testContext(), { blocks: [block] }));
      expect(narration.mode).toBe('template');
      expect(narration.as_of).toBe('2026-12-21');
      for (const segment of narration.segments) {
        // Lo que se oye va en palabras; lo exacto queda en el subtítulo.
        expect(hasLooseDigits(segment.spoken)).toBe(false);
        expect(segment.spoken.length).toBeLessThan(260);
      }
    },
  );

  it('dice la cifra redondeada y muestra la exacta, las dos del mismo dato', async () => {
    const summary = await deps.repo.getSummary(testContext());
    const narration = await narrate(testContext(), { blocks: [SOURCES[0]!] });
    const first = narration.segments[0]!;
    const exact = new Intl.NumberFormat('es-MX', {
      style: 'currency',
      currency: 'MXN',
      maximumFractionDigits: 0,
    }).format(summary.total_receivable);
    expect(first.caption).toContain(exact);
    expect(first.spoken).toContain('millones de pesos');
    expect(first.spoken).toMatch(/^Tu cartera suma /);
  });

  it('menciona la gráfica solo si está en pantalla', async () => {
    const ranking = { tool: 'get_top_debtors', args: { limit: 5 } };
    const withChart = await narrate(testContext(), {
      blocks: [{ type: 'bar_chart', source: ranking }],
    });
    const tableOnly = await narrate(testContext(), {
      blocks: [{ type: 'debtor_table', source: ranking }],
    });
    expect(withChart.segments.some((item) => item.spoken.includes('En la gráfica'))).toBe(true);
    expect(tableOnly.segments.some((item) => item.spoken.includes('En la gráfica'))).toBe(false);
  });

  it('reparte las frases entre varios resultados sin pasarse del tope', async () => {
    const narration = await narrate(testContext(), { blocks: SOURCES });
    expect(narration.segments).toHaveLength(NARRATION_LIMITS.maxSegments);
    // Cada uno de los primeros resultados conserva su conclusión.
    expect(narration.segments[0]!.spoken).toMatch(/^Tu cartera suma /);
    expect(narration.segments.some((item) => item.spoken.startsWith('Quien más te debe'))).toBe(
      true,
    );
  });

  it('una misma consulta en varios bloques se ejecuta una sola vez', async () => {
    const ranking = { tool: 'get_top_debtors', args: { limit: 5 } };
    const store = await loadSources(testContext(), deps, [ranking, { ...ranking }, ranking]);
    expect(store.all()).toHaveLength(1);
  });
});

describe('lo que manda el cliente es entrada no confiable', () => {
  it('rechaza una herramienta que no existe', async () => {
    await expect(
      narrate(testContext(), {
        blocks: [{ type: 'kpi', source: { tool: 'delete_everything', args: {} } }],
      }),
    ).rejects.toBeInstanceOf(NarrationError);
  });

  it('rechaza argumentos que la herramienta no acepta', async () => {
    await expect(
      narrate(testContext(), {
        blocks: [{ type: 'bar_chart', source: { tool: 'get_top_debtors', args: { limit: 5000 } } }],
      }),
    ).rejects.toBeInstanceOf(NarrationError);
    await expect(
      narrate(testContext(), {
        blocks: [
          { type: 'bar_chart', source: { tool: 'get_top_debtors', args: { limit: 5, extra: 1 } } },
        ],
      }),
    ).rejects.toBeInstanceOf(NarrationError);
  });
});
