import {
  NARRATION_LIMITS,
  VOICE_PHRASES,
  type AgingBucket,
  type NarratableBlock,
  type Narration,
  type NarrationSegment,
  type Source,
  type VoicePhrase,
  type VoicePhraseId,
} from '@cartera/contracts';
import type { RequestContext } from '../context.js';
import type { PortfolioRepository } from '../data/portfolio-repository.js';
import type { SpeechSynthesizer } from '../data/speech-synthesizer.js';
import {
  monthName,
  spokenCount,
  spokenDate,
  spokenDays,
  spokenInteger,
  spokenMoney,
  spokenPercent,
  type Gender,
} from '../domain/spoken.js';
import type { ToolRegistry } from '../tools/registry.js';
import { ToolError } from '../tools/types.js';
import { formatCount, formatDayMonth, formatDays, formatMoney, formatPercent } from './format.js';
import { TurnStore, type StoredResult } from './turn-store.js';

export interface NarrateInput {
  readonly blocks: ReadonlyArray<{ readonly type: NarratableBlock; readonly source: Source }>;
  /** `false`: solo el texto, sin voz de proveedor. */
  readonly speech?: boolean | undefined;
}

/** Puerto de narración: explica en voz lo que muestran unos bloques. */
export type Narrate = (ctx: RequestContext, input: NarrateInput) => Promise<Narration>;

/** Lo que mandó el cliente no se puede narrar. El mensaje es para la persona, en español. */
export class NarrationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'NarrationError';
  }
}

export interface NarrateDeps {
  readonly repo: PortfolioRepository;
  readonly tools: ToolRegistry;
  /** Voz de proveedor. Sin ella, la respuesta lleva solo texto y habla el navegador. */
  readonly speech?: SpeechSynthesizer | undefined;
  /** Tope de caracteres que se mandan sintetizar por petición. */
  readonly maxSpeechChars?: number | undefined;
  readonly log?: ((entry: Record<string, unknown>) => void) | undefined;
}

/** Frase fija de una llamada, dicha por la voz de proveedor si la hay. */
export type SpeakPhrase = (ctx: RequestContext, phrase: VoicePhraseId) => Promise<VoicePhrase>;

const DEFAULT_MAX_SPEECH_CHARS = 700;

/**
 * Pone voz de proveedor a unas frases que ya redactó el servidor. Es todo o nada: si falta el
 * proveedor, alguna frase falla o el total pasa del tope, ninguna lleva audio y habla el
 * navegador. Así una explicación nunca suena con dos voces, y un fallo del proveedor (cuota
 * agotada, red) degrada la voz sin tumbar la respuesta.
 */
async function voiced(
  ctx: RequestContext,
  deps: Pick<NarrateDeps, 'speech' | 'maxSpeechChars' | 'log'>,
  segments: readonly NarrationSegment[],
): Promise<{ voice: 'provider' | 'browser'; segments: NarrationSegment[] }> {
  const silent = { voice: 'browser' as const, segments: [...segments] };
  const { speech } = deps;
  if (!speech) return silent;

  const chars = segments.reduce((sum, item) => sum + item.spoken.length, 0);
  if (chars > (deps.maxSpeechChars ?? DEFAULT_MAX_SPEECH_CHARS)) {
    deps.log?.({ event: 'speech_skipped', request_id: ctx.request_id, reason: 'too-long', chars });
    return silent;
  }

  const startedAt = Date.now();
  try {
    const audios = await Promise.all(segments.map((item) => speech.synthesize(item.spoken)));
    deps.log?.({
      event: 'speech',
      request_id: ctx.request_id,
      chars,
      segments: segments.length,
      duration_ms: Date.now() - startedAt,
    });
    return {
      voice: 'provider',
      segments: segments.map((item, index) => ({ ...item, audio: audios[index]! })),
    };
  } catch (error) {
    // Nunca el texto ni el audio: solo qué pasó.
    deps.log?.({
      event: 'speech_failed',
      request_id: ctx.request_id,
      chars,
      message: error instanceof Error ? error.message : String(error),
    });
    return silent;
  }
}

function stableArgs(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableArgs).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.entries(value)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([key, item]) => `${key}:${stableArgs(item)}`)
      .join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

/**
 * Vuelve a ejecutar las consultas que produjeron unos bloques y deja los resultados en un
 * almacén, igual que dentro de un turno. Es el único camino para trabajar con algo que ya está
 * en pantalla o guardado: del cliente llega `source`, que es entrada no confiable, y nunca
 * cifras. Pasa por el mismo registro y la misma validación que las llamadas del planificador.
 */
export async function loadSources(
  ctx: RequestContext,
  deps: NarrateDeps,
  sources: readonly Source[],
): Promise<TurnStore> {
  const store = new TurnStore();
  const seen = new Set<string>();

  for (const source of sources) {
    const key = `${source.tool}|${stableArgs(source.args)}`;
    if (seen.has(key)) continue;
    if (seen.size >= NARRATION_LIMITS.maxSources) break;
    seen.add(key);

    // El registro solo tiene herramientas sin efecto (`read` y `prepare`): no existe `write`.
    const tool = deps.tools.get(source.tool);
    if (!tool) throw new NarrationError('Esa respuesta viene de una consulta que ya no existe.');
    const parsed = tool.inputSchema.safeParse(source.args);
    if (!parsed.success) {
      throw new NarrationError('Esa respuesta viene de una consulta que ya no es válida.');
    }

    try {
      const result = await tool.execute({ ctx, repo: deps.repo }, parsed.data);
      if (result.kind !== 'customer_matches') {
        store.put(result, { tool: source.tool, args: parsed.data as Record<string, unknown> });
      }
    } catch (error) {
      // Por ejemplo, un borrador cuyas facturas ya se pagaron: no hay nada que explicar de él.
      if (!(error instanceof ToolError)) throw error;
    }
  }
  return store;
}

// --- Plantillas: explican, no leen ------------------------------------------------------------

/** Un dato dicho de dos maneras: en palabras para la voz y exacto para el subtítulo. */
interface Value {
  readonly spoken: string;
  readonly caption: string;
}
type Part = string | Value;

const capitalize = (text: string) => text.charAt(0).toLocaleUpperCase('es-MX') + text.slice(1);

function segment(...parts: Part[]): NarrationSegment {
  const pick = (key: keyof Value) =>
    capitalize(parts.map((part) => (typeof part === 'string' ? part : part[key])).join(''));
  return { spoken: pick('spoken'), caption: pick('caption') };
}

const money = (value: number): Value => ({
  spoken: spokenMoney(value),
  caption: formatMoney(Math.abs(value)),
});
/** Con su artículo: "el 39.2 %" se dice "el treinta y nueve por ciento". */
const percent = (share: number): Value => ({
  spoken: spokenPercent(share),
  caption: `el ${formatPercent(share)}`,
});
const days = (value: number): Value => ({ spoken: spokenDays(value), caption: formatDays(value) });
const count = (value: number, singular: string, plural: string, gender: Gender): Value => ({
  spoken: spokenCount(value, singular, plural, gender),
  caption: `${formatCount(value)} ${value === 1 ? singular : plural}`,
});
const quantity = (value: number): Value => ({
  spoken: spokenInteger(value, { beforeNoun: true }),
  caption: formatCount(value),
});
const date = (value: string): Value => ({
  spoken: spokenDate(value),
  caption: formatDayMonth(value),
});
/** Los nombres salen del repositorio y se dicen tal cual. */
const name = (text: string): Value => ({ spoken: text, caption: text });

const BUCKET_NAMES: Record<AgingBucket['bucket'], Value> = {
  current: { spoken: 'lo que va al corriente', caption: 'lo que va al corriente' },
  '1-30': { spoken: 'uno a treinta días de atraso', caption: '1 a 30 días de atraso' },
  '31-60': { spoken: 'treinta y uno a sesenta días de atraso', caption: '31 a 60 días de atraso' },
  '61-90': { spoken: 'sesenta y uno a noventa días de atraso', caption: '61 a 90 días de atraso' },
  '90+': { spoken: 'más de noventa días de atraso', caption: 'más de 90 días de atraso' },
};

function maxBy<Item>(items: readonly Item[], score: (item: Item) => number): Item | undefined {
  let best: Item | undefined;
  for (const item of items) if (best === undefined || score(item) > score(best)) best = item;
  return best;
}

/**
 * Frases de un resultado, de la más importante a la menos: primero la conclusión, luego lo que
 * destaca en la gráfica o la tabla y al final qué se puede hacer. Las cifras salen del dato; el
 * texto fijo no lleva ninguna.
 */
function explain(stored: StoredResult, shown: ReadonlySet<NarratableBlock>): NarrationSegment[] {
  switch (stored.kind) {
    case 'portfolio_summary': {
      const data = stored.data;
      if (data.total_receivable <= 0) return [segment('Hoy no tienes saldo por cobrar.')];
      return [
        segment(
          'Tu cartera suma ',
          money(data.total_receivable),
          '. De eso, ',
          money(data.total_overdue),
          ' ya está vencido: es ',
          percent(data.total_overdue / data.total_receivable),
          ' del total.',
        ),
        segment(
          'En la próxima semana vencen ',
          money(data.due_within_7_days),
          ', y en promedio tardas ',
          days(data.average_days_to_collect),
          ' en cobrar.',
        ),
      ];
    }

    case 'debtor_ranking': {
      const data = stored.data;
      const top = data.rows[0];
      if (!top) return [segment('Ningún cliente tiene saldo pendiente.')];
      const slowest = maxBy(data.rows, (row) => row.oldest_days_overdue);
      const where = shown.has('bar_chart') ? 'En la gráfica se ve que tus ' : 'Tus ';
      const segments = [
        segment(
          'Quien más te debe es ',
          name(top.display_name),
          ', con ',
          money(top.amount_remaining),
          '.',
        ),
        segment(
          where,
          quantity(data.rows.length),
          ' mayores deudores concentran ',
          percent(data.top_share),
          ' de tu cartera',
          ...(data.top_overdue > 0
            ? [', y ', money(data.top_overdue), ' de ese saldo ya está vencido.']
            : ['.']),
        ),
      ];
      if (slowest && slowest.oldest_days_overdue > 0) {
        segments.push(
          segment(
            'El atraso más largo es el de ',
            name(slowest.display_name),
            ', con ',
            days(slowest.oldest_days_overdue),
            '.',
          ),
        );
      }
      segments.push(
        segment('Si quieres, pídeme un recordatorio para ', name(top.display_name), '.'),
      );
      return segments;
    }

    case 'invoice_list': {
      const data = stored.data;
      if (data.total_count === 0) return [segment('No hay facturas que cumplan con ese filtro.')];
      const args = stored.source.args;
      const opening =
        typeof args.due_within_days === 'number'
          ? args.due_within_days === 7
            ? 'Esta semana vencen '
            : 'Pronto vencen '
          : args.status === 'overdue'
            ? 'Tienes vencidas '
            : args.status === 'paid'
              ? 'Tienes pagadas '
              : 'Tienes con saldo ';
      const biggest = maxBy(data.rows, (row) => row.amount_remaining);
      const segments = [
        segment(
          opening,
          count(data.total_count, 'factura', 'facturas', 'f'),
          ' por ',
          money(data.total_remaining),
          '.',
        ),
      ];
      if (biggest && biggest.amount_remaining > 0) {
        segments.push(
          segment(
            'La más grande es de ',
            name(biggest.customer_display_name),
            ', por ',
            money(biggest.amount_remaining),
            biggest.days_until_due >= 0 ? ', y vence el ' : ', y venció el ',
            date(biggest.date_due),
            '.',
          ),
        );
      }
      segments.push(
        segment('Desde la tabla puedes preparar un recordatorio; nada se envía sin tu aprobación.'),
      );
      return segments;
    }

    case 'aging': {
      const data = stored.data;
      if (data.total_receivable <= 0) return [segment('Hoy no tienes saldo por cobrar.')];
      const late = data.buckets.filter((bucket) => bucket.bucket !== 'current');
      const overdue = late.reduce((sum, bucket) => sum + bucket.amount, 0);
      if (overdue <= 0) return [segment('Toda tu cartera va al corriente: no hay saldo vencido.')];
      const heaviest = maxBy(late, (bucket) => bucket.amount);
      const oldest = late.find((bucket) => bucket.bucket === '90+');
      const segments = [
        segment(
          percent(overdue / data.total_receivable),
          ' de tu cartera está vencido: ',
          money(overdue),
          ' de ',
          money(data.total_receivable),
          '.',
        ),
      ];
      if (heaviest) {
        segments.push(
          segment(
            'El tramo que más pesa es el de ',
            BUCKET_NAMES[heaviest.bucket],
            ', con ',
            money(heaviest.amount),
            ' en ',
            count(heaviest.invoices, 'factura', 'facturas', 'f'),
            '.',
          ),
        );
      }
      if (oldest && oldest.amount > 0 && oldest !== heaviest) {
        segments.push(
          segment(
            'Lo que lleva ',
            BUCKET_NAMES['90+'],
            ' suma ',
            money(oldest.amount),
            '; suele ser lo más difícil de recuperar.',
          ),
        );
      }
      return segments;
    }

    case 'collections_trend': {
      const data = stored.data;
      const current = data.points.at(-1);
      if (!current) return [segment('Todavía no hay cobros registrados.')];
      const best = maxBy(data.points, (point) => point.amount_collected);
      const segments = [
        segment(
          'En ',
          monthName(current.month),
          ' llevas cobrado ',
          money(current.amount_collected),
          ', ',
          money(data.change_vs_previous_month),
          data.change_vs_previous_month >= 0 ? ' más' : ' menos',
          ' que el mes anterior. El mes todavía no termina.',
        ),
      ];
      if (best && best.month !== current.month) {
        segments.push(
          segment(
            'Tu mejor mes del periodo fue ',
            monthName(best.month),
            ', con ',
            money(best.amount_collected),
            ' cobrados.',
          ),
        );
      }
      return segments;
    }

    case 'reminder_draft': {
      const data = stored.data;
      return [
        segment(
          'Preparé un recordatorio para ',
          name(data.customer_display_name),
          ' por ',
          money(data.amount_total),
          ', de ',
          count(data.invoice_ids.length, 'factura', 'facturas', 'f'),
          '.',
        ),
        segment('Revísalo en pantalla: no se envía hasta que tú lo apruebes.'),
      ];
    }
  }
}

/**
 * Narración canónica: la redacta el servidor, sin modelo. Es determinista, no tarda y cumple
 * por construcción la regla de que las cifras salen de los datos. Reparte las frases entre los
 * resultados por turnos, para que ninguno se quede sin su conclusión.
 */
export function canonicalNarration(
  store: TurnStore,
  shown: ReadonlySet<NarratableBlock>,
  asOf: string,
): Narration | null {
  const queues = store.all().map((stored) => explain(stored, shown));
  const taken = queues.map(() => 0);
  let total = 0;
  for (let round = 0; total < NARRATION_LIMITS.maxSegments; round += 1) {
    let progressed = false;
    for (let index = 0; index < queues.length && total < NARRATION_LIMITS.maxSegments; index += 1) {
      if (round < (queues[index]?.length ?? 0)) {
        taken[index] = round + 1;
        total += 1;
        progressed = true;
      }
    }
    if (!progressed) break;
  }

  const segments = queues.flatMap((queue, index) => queue.slice(0, taken[index]));
  return segments.length > 0 ? { as_of: asOf, mode: 'template', voice: 'browser', segments } : null;
}

/** Crea el puerto `Narrate` con sus dependencias. */
export function createNarrate(deps: NarrateDeps): Narrate {
  return async (ctx, input) => {
    const store = await loadSources(
      ctx,
      deps,
      input.blocks.map((block) => block.source),
    );
    const narration = canonicalNarration(
      store,
      new Set(input.blocks.map((block) => block.type)),
      ctx.today,
    );
    if (!narration) throw new NarrationError('No hay nada que explicar en esa respuesta.');
    if (input.speech === false) return narration;
    return { ...narration, ...(await voiced(ctx, deps, narration.segments)) };
  };
}

/** Crea el puerto `SpeakPhrase`: el texto sale del contrato, nunca de la petición. */
export function createSpeakPhrase(
  deps: Pick<NarrateDeps, 'speech' | 'maxSpeechChars' | 'log'>,
): SpeakPhrase {
  return async (ctx, phrase) => {
    const text = VOICE_PHRASES[phrase];
    const { voice, segments } = await voiced(ctx, deps, [{ spoken: text, caption: text }]);
    return { voice, segment: segments[0]! };
  };
}
