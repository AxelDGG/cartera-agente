'use client';

import { z } from 'zod';
import { BlockSchema, CATALOG_VERSION, IsoDateSchema } from '@cartera/contracts';
import type { ChartBlock, SaveResult } from '@/features/surface/types';
import { createLocalStore, useLocalStore } from '@/shared/lib/local-store';

/** Tope de gráficas guardadas: cada una monta una gráfica completa al abrir el panel. */
export const MAX_SAVED_CHARTS = 12;

const CHART_TYPES: ReadonlySet<string> = new Set(['bar_chart', 'line_chart', 'aging_chart']);

/**
 * Una gráfica guardada es el bloque tal como lo armó el servidor, no una imagen: se vuelve a
 * pintar con el mismo catálogo. El dato queda congelado al día en que se guardó (`as_of`).
 * Este esquema vive en el cliente porque no viaja: lo guardado nunca regresa al servidor.
 */
const SavedChartSchema = z.object({
  v: z.string(),
  id: z.string().min(1),
  saved_at: z.iso.datetime(),
  as_of: IsoDateSchema.nullable(),
  question: z.string(),
  block: BlockSchema,
});

export interface SavedChart extends Omit<z.infer<typeof SavedChartSchema>, 'block'> {
  readonly block: ChartBlock;
}

/** Lo leído del navegador es entrada no confiable: puede venir de un despliegue anterior. */
function parse(value: unknown): SavedChart | null {
  const parsed = SavedChartSchema.safeParse(value);
  if (!parsed.success || !CHART_TYPES.has(parsed.data.block.type)) return null;
  return parsed.data as SavedChart;
}

function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`;
  if (value && typeof value === 'object') {
    const entries = Object.entries(value).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([key, item]) => `${key}:${stable(item)}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

/**
 * Identidad de una gráfica: su tipo y la consulta que la produjo. Guardar dos veces la misma
 * no la duplica, sin importar el orden de los argumentos.
 */
export function chartId(block: Pick<ChartBlock, 'type' | 'source'>): string {
  const text = `${block.type}|${block.source.tool}|${stable(block.source.args)}`;
  let hash = 0x811c9dc5; // FNV-1a de 32 bits
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return `${block.type}-${(hash >>> 0).toString(36)}`;
}

const store = createLocalStore<SavedChart>({
  key: 'cartera:guardadas:v1',
  max: MAX_SAVED_CHARTS,
  parse,
});

export const savedCharts = {
  /** Guarda la gráfica o, si ya estaba, la quita. */
  toggle(input: { block: ChartBlock; question: string; asOf: string | null }): SaveResult {
    const id = chartId(input.block);
    const current = store.get();
    if (current.some((item) => item.id === id)) {
      store.set(current.filter((item) => item.id !== id));
      return 'removed';
    }
    if (current.length >= MAX_SAVED_CHARTS) return 'full';
    store.set([
      {
        v: CATALOG_VERSION,
        id,
        saved_at: new Date().toISOString(),
        as_of: input.asOf,
        question: input.question,
        block: input.block,
      },
      ...current,
    ]);
    return 'saved';
  },
  remove(id: string) {
    store.set(store.get().filter((item) => item.id !== id));
  },
};

export function useSavedCharts(): readonly SavedChart[] {
  return useLocalStore(store);
}
