/**
 * Cifras para ser dichas en voz alta, en español de México. Es dominio puro: recibe números del
 * repositorio y devuelve palabras. Ningún modelo participa, así que lo que se oye sale de los
 * datos igual que lo que se ve.
 *
 * Al hablar se redondea (nadie dice "un millón seiscientos setenta mil novecientos treinta y
 * nueve"), y el redondeo se confiesa: "casi" si se redondeó hacia arriba, "poco más de" si fue
 * hacia abajo. Ese matiz lo decide aquí el servidor, que es quien sabe hacia dónde redondeó.
 */

const UNITS = [
  'cero',
  'uno',
  'dos',
  'tres',
  'cuatro',
  'cinco',
  'seis',
  'siete',
  'ocho',
  'nueve',
  'diez',
  'once',
  'doce',
  'trece',
  'catorce',
  'quince',
  'dieciséis',
  'diecisiete',
  'dieciocho',
  'diecinueve',
  'veinte',
  'veintiuno',
  'veintidós',
  'veintitrés',
  'veinticuatro',
  'veinticinco',
  'veintiséis',
  'veintisiete',
  'veintiocho',
  'veintinueve',
] as const;

const TENS = [
  '',
  '',
  'veinte',
  'treinta',
  'cuarenta',
  'cincuenta',
  'sesenta',
  'setenta',
  'ochenta',
  'noventa',
] as const;

const HUNDREDS = [
  '',
  'ciento',
  'doscientos',
  'trescientos',
  'cuatrocientos',
  'quinientos',
  'seiscientos',
  'setecientos',
  'ochocientos',
  'novecientos',
] as const;

export type Gender = 'm' | 'f';

/** Cómo termina un número que acaba en uno: "veintiuno", "veintiún pesos", "veintiuna facturas". */
type One = 'uno' | 'un' | 'una';

function belowThousand(value: number, one: One, gender: Gender): string {
  if (value === 100) return 'cien';
  const words: string[] = [];
  const hundreds = Math.floor(value / 100);
  const rest = value % 100;

  if (hundreds > 0) {
    const word = HUNDREDS[hundreds] ?? '';
    words.push(gender === 'f' && hundreds > 1 ? word.replace(/os$/, 'as') : word);
  }

  if (rest === 1) words.push(one);
  else if (rest === 21)
    words.push(one === 'uno' ? 'veintiuno' : one === 'un' ? 'veintiún' : 'veintiuna');
  else if (rest > 0 && rest < 30) words.push(UNITS[rest] ?? '');
  else if (rest >= 30) {
    const unit = rest % 10;
    const tens = TENS[Math.floor(rest / 10)] ?? '';
    words.push(unit === 0 ? tens : `${tens} y ${unit === 1 ? one : (UNITS[unit] ?? '')}`);
  }
  return words.join(' ');
}

export interface SpokenOptions {
  /** Género de lo que se cuenta: "doscientas facturas", "veintiuna facturas". */
  readonly gender?: Gender;
  /** `true` si le sigue un sustantivo: "veintiún días" en vez de "veintiuno". */
  readonly beforeNoun?: boolean;
}

/** Entero no negativo en palabras: `1_250_000` → "un millón doscientos cincuenta mil". */
export function spokenInteger(value: number, options: SpokenOptions = {}): string {
  const gender = options.gender ?? 'm';
  const whole = Math.round(Math.abs(value));
  if (whole === 0) return 'cero';

  const millions = Math.floor(whole / 1_000_000);
  const thousands = Math.floor((whole % 1_000_000) / 1_000);
  const rest = whole % 1_000;
  const words: string[] = [];

  if (millions === 1) words.push('un millón');
  else if (millions > 1) words.push(`${spokenInteger(millions, { beforeNoun: true })} millones`);

  // Ante "mil" el uno se apocopa también en femenino: "veintiún mil facturas".
  if (thousands === 1) words.push('mil');
  else if (thousands > 1) words.push(`${belowThousand(thousands, 'un', gender)} mil`);

  if (rest > 0) {
    const one: One = options.beforeNoun ? (gender === 'f' ? 'una' : 'un') : 'uno';
    words.push(belowThousand(rest, one, gender));
  }
  return words.join(' ');
}

/** Redondea a `digits` cifras significativas: `1_670_939` → `1_700_000`. */
export function roundSignificant(value: number, digits = 2): number {
  if (value === 0) return 0;
  const magnitude = 10 ** (Math.floor(Math.log10(Math.abs(value))) - digits + 1);
  return Math.round(value / magnitude) * magnitude;
}

/** El matiz del redondeo. Si la diferencia no se nota, no se dice nada. */
function approximation(exact: number, rounded: number, tolerance: number): string {
  const difference = rounded - exact;
  if (Math.abs(difference) <= tolerance) return '';
  return difference > 0 ? 'casi ' : 'poco más de ';
}

/** `1_670_939` → "casi un millón setecientos mil pesos". Siempre en valor absoluto. */
export function spokenMoney(value: number): string {
  const exact = Math.abs(value);
  const whole = Math.round(exact);
  const rounded = whole < 100 ? whole : roundSignificant(whole, 2);
  const words = spokenInteger(rounded, { beforeNoun: true });
  // "dos millones de pesos", pero "dos millones quinientos mil pesos".
  const unit =
    rounded === 1
      ? 'peso'
      : rounded >= 1_000_000 && rounded % 1_000_000 === 0
        ? 'de pesos'
        : 'pesos';
  return `${approximation(exact, rounded, Math.max(0.5, exact * 0.005))}${words} ${unit}`;
}

/**
 * `0.39` → "el treinta y nueve por ciento". Lleva su artículo porque el matiz del redondeo se
 * funde con él: "casi el cincuenta y tres por ciento", "poco más del cincuenta y dos por ciento".
 */
export function spokenPercent(share: number): string {
  const exact = Math.abs(share) * 100;
  const rounded = Math.round(exact);
  const difference = rounded - exact;
  const article =
    Math.abs(difference) <= 0.25 ? 'el ' : difference > 0 ? 'casi el ' : 'poco más del ';
  return `${article}${spokenInteger(rounded, { beforeNoun: true })} por ciento`;
}

/** `34.2` → "treinta y cuatro días". */
export function spokenDays(value: number): string {
  const exact = Math.abs(value);
  const rounded = Math.round(exact);
  const words = spokenInteger(rounded, { beforeNoun: true });
  return `${approximation(exact, rounded, 0.25)}${words} ${rounded === 1 ? 'día' : 'días'}`;
}

/** `(8, 'factura', 'facturas', 'f')` → "ocho facturas"; con uno, "una factura". */
export function spokenCount(
  value: number,
  singular: string,
  plural: string,
  gender: Gender,
): string {
  const whole = Math.round(Math.abs(value));
  return `${spokenInteger(whole, { gender, beforeNoun: true })} ${whole === 1 ? singular : plural}`;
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

/** Nombre del mes de una fecha `YYYY-MM-DD` o de un mes `YYYY-MM`. */
export function monthName(date: string): string {
  return MONTH_NAMES[Number(date.slice(5, 7)) - 1] ?? date;
}

/** `2026-12-23` → "veintitrés de diciembre"; el día uno se dice "primero". */
export function spokenDate(date: string): string {
  const day = Number(date.slice(8, 10));
  return `${day === 1 ? 'primero' : spokenInteger(day)} de ${monthName(date)}`;
}
