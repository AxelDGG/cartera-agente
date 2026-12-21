import { Decimal } from 'decimal.js';

/**
 * El dinero se calcula con decimal.js y solo al final se convierte al número con dos
 * decimales que viaja en el contrato. Nunca se suman flotantes directamente.
 */
export function toMoney(value: Decimal): number {
  return value.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber();
}

export function sumMoney(values: Iterable<number>): number {
  let total = new Decimal(0);
  for (const value of values) total = total.plus(value);
  return toMoney(total);
}

export function subtractMoney(a: number, b: number): number {
  return toMoney(new Decimal(a).minus(b));
}

/** Proporción de `part` sobre `whole`, entre 0 y 1 con cuatro decimales. Cero si no hay total. */
export function share(part: number, whole: number): number {
  if (whole <= 0) return 0;
  return new Decimal(part).div(whole).toDecimalPlaces(4, Decimal.ROUND_HALF_UP).toNumber();
}
