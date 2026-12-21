import type { Source } from '@cartera/contracts';
import type { TurnData } from '../tools/types.js';

export type StoredResult = TurnData & { readonly ref: string; readonly source: Source };

/**
 * Resultados de las herramientas de UN turno. Se crea dentro de la petición, nunca a nivel de
 * módulo: una instancia atiende varias peticiones a la vez y las referencias `d1`, `d2` de un
 * turno no deben cruzarse con las de otro.
 */
export class TurnStore {
  readonly #results = new Map<string, StoredResult>();

  put(result: TurnData, source: Source): StoredResult {
    const stored = { ...result, ref: `d${this.#results.size + 1}`, source } as StoredResult;
    this.#results.set(stored.ref, stored);
    return stored;
  }

  get(ref: string): StoredResult | undefined {
    return this.#results.get(ref);
  }

  all(): StoredResult[] {
    return [...this.#results.values()];
  }
}
