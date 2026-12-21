import { SurfaceSpecSchema, type SurfaceSpec } from '@cartera/contracts';
import type { RequestContext } from '../context.js';
import type { PortfolioRepository } from '../data/portfolio-repository.js';
import type { ToolRegistry } from '../tools/registry.js';
import { ToolError } from '../tools/types.js';
import { canonicalSpec, hydrateSurface } from './hydrate.js';
import type { ToolCaller, TurnPlanner } from './planner.js';
import { TurnStore } from './turn-store.js';
import type { RunTurn, TurnEmitter, TurnInput } from './turn.js';

export interface RunTurnDeps {
  readonly repo: PortfolioRepository;
  readonly tools: ToolRegistry;
  readonly planner: TurnPlanner;
  /** Planificador de respaldo (el guion) si el principal falla o agota el tiempo. */
  readonly fallback?: TurnPlanner | undefined;
  readonly timeoutMs: number;
  readonly log?: ((entry: Record<string, unknown>) => void) | undefined;
}

const MAX_TOOL_CALLS = 8;

const EMPTY_SPEC: SurfaceSpec = {
  title: 'No pude armar la respuesta',
  blocks: [{ type: 'text', text: 'Intenta de nuevo o prueba con una de las sugerencias.' }],
};

/**
 * Ejecuta las herramientas del registro para un planificador y guarda los resultados en el
 * almacén del turno. Es el único camino por el que un dato llega a la superficie.
 */
function createToolCaller(
  ctx: RequestContext,
  deps: RunTurnDeps,
  store: TurnStore,
  emit: TurnEmitter,
  calls: string[],
): ToolCaller {
  return {
    async call(name, input) {
      const tool = deps.tools.get(name);
      if (!tool) return { ok: false, error: `La herramienta "${name}" no existe.` };
      if (calls.length >= MAX_TOOL_CALLS) {
        return { ok: false, error: 'Se alcanzó el máximo de consultas para este turno.' };
      }
      const parsed = tool.inputSchema.safeParse(input);
      if (!parsed.success) {
        return { ok: false, error: `Parámetros inválidos: ${parsed.error.issues[0]?.message}` };
      }

      calls.push(name);
      emit({ type: 'status', status: { step: 'reading', label: tool.statusLabel } });
      try {
        const result = await tool.execute({ ctx, repo: deps.repo }, parsed.data);
        const stored =
          result.kind === 'customer_matches'
            ? null
            : store.put(result, { tool: name, args: parsed.data as Record<string, unknown> });
        return { ok: true, ref: stored?.ref ?? null, result, summary: tool.summarize(result) };
      } catch (error) {
        if (error instanceof ToolError) return { ok: false, error: error.message };
        throw error;
      }
    },
  };
}

async function planWith(
  planner: TurnPlanner,
  ctx: RequestContext,
  input: TurnInput,
  deps: RunTurnDeps,
  emit: TurnEmitter,
  signal: AbortSignal,
) {
  const store = new TurnStore();
  const calls: string[] = [];
  const proposed = await planner.plan(
    ctx,
    input,
    createToolCaller(ctx, deps, store, emit, calls),
    signal,
  );
  // Lo que devuelve un planificador es entrada no confiable: se valida igual que cualquier otra.
  const parsed = proposed ? SurfaceSpecSchema.safeParse(proposed) : null;
  const spec = parsed?.success ? parsed.data : (canonicalSpec(store) ?? EMPTY_SPEC);
  return { store, calls, spec, closed: parsed?.success === true };
}

/** Crea el puerto `RunTurn` con sus dependencias. */
export function createRunTurn(deps: RunTurnDeps): RunTurn {
  return async (ctx, input, emit, signal) => {
    const startedAt = Date.now();
    const turnSignal = AbortSignal.any([signal, AbortSignal.timeout(deps.timeoutMs)]);
    emit({ type: 'status', status: { step: 'thinking', label: 'Revisando tu cartera' } });

    let mode = deps.planner.mode;
    let fallbackReason: string | null = null;
    let planned;
    try {
      planned = await planWith(deps.planner, ctx, input, deps, emit, turnSignal);
    } catch (error) {
      // Si quien preguntó ya se fue, no tiene caso responder con el guion.
      if (signal.aborted || !deps.fallback) throw error;
      fallbackReason = turnSignal.aborted ? 'agent-timeout' : 'provider-unavailable';
      mode = deps.fallback.mode;
      deps.log?.({
        event: 'fallback',
        request_id: ctx.request_id,
        reason: fallbackReason,
        message: error instanceof Error ? error.message : String(error),
      });
      planned = await planWith(deps.fallback, ctx, input, deps, emit, signal);
    }

    emit({ type: 'status', status: { step: 'rendering', label: 'Armando la respuesta' } });
    const { surface, dropped } = hydrateSurface(
      planned.spec,
      planned.store,
      `s_${ctx.request_id}`,
      ctx.today,
    );

    emit({ type: 'surface', surface });
    emit({
      type: 'done',
      turn: {
        request_id: ctx.request_id,
        mode,
        fallback_reason: fallbackReason,
        dropped_blocks: dropped.length,
      },
    });

    deps.log?.({
      event: 'turn_plan',
      request_id: ctx.request_id,
      mode,
      fallback_reason: fallbackReason,
      tools: planned.calls,
      closed_with_surface: planned.closed,
      blocks: surface.blocks.map((block) => block.type),
      dropped,
      duration_ms: Date.now() - startedAt,
    });
  };
}
