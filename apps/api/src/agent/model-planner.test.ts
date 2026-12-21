import { MockLanguageModelV3 } from 'ai/test';
import { describe, expect, it } from 'vitest';
import { buildRunTurn, runAndCollect } from '../test/harness.js';
import { createToolRegistry } from '../tools/registry.js';
import { createModelPlanner } from './model-planner.js';
import { buildSystemPrompt } from './prompt.js';
import { toStrictJsonSchema } from './strict-schema.js';

type GenerateResult = Awaited<ReturnType<MockLanguageModelV3['doGenerate']>>;

const usage = {
  inputTokens: { total: 10, noCache: 10, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 5, text: 5, reasoning: 0 },
} as unknown as GenerateResult['usage'];

/** Un paso del modelo simulado: llamadas a herramientas, o texto final si no hay ninguna. */
function step(calls: Array<[name: string, input: unknown]>): GenerateResult {
  return {
    content:
      calls.length > 0
        ? calls.map(([toolName, input], index) => ({
            type: 'tool-call' as const,
            toolCallId: `call_${toolName}_${index}`,
            toolName,
            input: JSON.stringify(input),
          }))
        : [{ type: 'text' as const, text: 'Listo.' }],
    finishReason: (calls.length > 0
      ? { unified: 'tool-calls', raw: 'tool_use' }
      : { unified: 'stop', raw: 'end_turn' }) as GenerateResult['finishReason'],
    usage,
    warnings: [],
  };
}

function plannerWith(steps: GenerateResult[]) {
  let index = 0;
  const model = new MockLanguageModelV3({
    doGenerate: async () => steps[Math.min(index++, steps.length - 1)]!,
  });
  return {
    model,
    planner: createModelPlanner({ model, tools: createToolRegistry() }),
  };
}

describe('planificador con modelo', () => {
  it('consulta, cierra con render_surface y el servidor pone las cifras', async () => {
    const { planner } = plannerWith([
      step([['get_top_debtors', { limit: 5 }]]),
      step([
        [
          'render_surface',
          {
            title: 'Tus mayores deudores',
            blocks: [
              { type: 'kpi', data_ref: 'd1', metric: 'top_debtor' },
              { type: 'text', text: 'Concentran {{d1.top_share}} de tu cartera.' },
              { type: 'debtor_table', data_ref: 'd1' },
            ],
          },
        ],
      ]),
    ]);
    const { runTurn } = buildRunTurn({ planner });
    const { surface, turn } = await runAndCollect(runTurn, '¿Quién me debe más?');

    expect(turn).toMatchObject({ mode: 'model', dropped_blocks: 0 });
    expect(surface.blocks.map((block) => block.type)).toEqual(['kpi', 'text', 'debtor_table']);
    const text = surface.blocks[1];
    expect(text?.type === 'text' && text.text).toMatch(/^Concentran [\d.]+ % de tu cartera\.$/);
  });

  it('le devuelve al modelo una corrección si escribe cifras, y acepta el segundo intento', async () => {
    const { planner, model } = plannerWith([
      step([['get_portfolio_summary', {}]]),
      step([
        [
          'render_surface',
          { title: 'Resumen', blocks: [{ type: 'text', text: 'Te deben $11,031,815.' }] },
        ],
      ]),
      step([
        [
          'render_surface',
          {
            title: 'Resumen',
            blocks: [{ type: 'text', text: 'Te deben {{d1.total_receivable}}.' }],
          },
        ],
      ]),
    ]);
    const { runTurn } = buildRunTurn({ planner });
    const { surface, turn } = await runAndCollect(runTurn, 'resumen');

    expect(model.doGenerateCalls).toHaveLength(3);
    expect(turn.dropped_blocks).toBe(0);
    expect(surface.blocks).toEqual([{ type: 'text', text: 'Te deben $11,031,815.' }]);
  });

  it('si el modelo nunca cierra, el servidor arma la superficie canónica', async () => {
    const { planner } = plannerWith([step([['get_aging', {}]]), step([])]);
    const { runTurn } = buildRunTurn({ planner });
    const { surface } = await runAndCollect(runTurn, 'antigüedad');
    expect(surface.blocks.map((block) => block.type)).toEqual(['aging_chart']);
  });

  it('una llamada con parámetros fuera de rango no se ejecuta', async () => {
    const { planner } = plannerWith([step([['get_top_debtors', { limit: 9999 }]]), step([])]);
    const { runTurn } = buildRunTurn({ planner });
    const { surface } = await runAndCollect(runTurn, 'todos los deudores');
    expect(surface.blocks.map((block) => block.type)).toEqual(['text']);
  });
});

describe('lo que ve el modelo', () => {
  it('los esquemas estrictos no llevan palabras clave que el proveedor rechaza', () => {
    for (const tool of createToolRegistry().values()) {
      const schema = JSON.stringify(toStrictJsonSchema(tool.inputSchema));
      expect(schema, tool.name).not.toMatch(
        /"(minimum|maximum|minLength|maxLength|pattern|format)"/,
      );
      expect(schema, tool.name).toContain('"additionalProperties":false');
    }
  });

  it('el prompt no lleva fecha ni hora y nombra cada bloque del catálogo', () => {
    const prompt = buildSystemPrompt();
    expect(prompt).not.toMatch(/20\d\d/);
    for (const block of [
      'kpi',
      'bar_chart',
      'line_chart',
      'aging_chart',
      'invoice_table',
      'debtor_table',
      'reminder_draft',
    ]) {
      expect(prompt).toContain(`- ${block}:`);
    }
  });
});
