import type { SurfaceSpec, TurnMode } from '@cartera/contracts';
import type { RequestContext } from '../context.js';
import type { ToolResult } from '../tools/types.js';
import type { TurnInput } from './turn.js';

/** Resultado de llamar una herramienta desde un planificador. */
export type ToolCallOutcome =
  | {
      readonly ok: true;
      /** Referencia para ligar bloques; `null` si el resultado es solo de consulta. */
      readonly ref: string | null;
      readonly result: ToolResult;
      /** Lo que se le muestra al modelo. */
      readonly summary: unknown;
    }
  | { readonly ok: false; readonly error: string };

export interface ToolCaller {
  call(name: string, input: unknown): Promise<ToolCallOutcome>;
}

/**
 * Decide un turno: qué consultar y qué superficie proponer. Dos adaptadores (modelo y guion)
 * comparten registro de herramientas, validación e hidratación: ninguno puede poner una cifra
 * en pantalla por su cuenta.
 *
 * Devuelve `null` si consultó datos pero no cerró con una superficie.
 */
export interface TurnPlanner {
  readonly mode: TurnMode;
  plan(
    ctx: RequestContext,
    input: TurnInput,
    tools: ToolCaller,
    signal: AbortSignal,
  ): Promise<SurfaceSpec | null>;
}
