/** Fechas de calendario `YYYY-MM-DD`. Se operan en UTC para que no dependan del servidor. */

const DAY_MS = 86_400_000;

function toUtc(date: string): number {
  const [year, month, day] = date.split('-').map(Number) as [number, number, number];
  return Date.UTC(year, month - 1, day);
}

function fromUtc(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

export function addDays(date: string, days: number): string {
  return fromUtc(toUtc(date) + days * DAY_MS);
}

/** Días de `from` a `to`: positivo si `to` es posterior. */
export function daysBetween(from: string, to: string): number {
  return Math.round((toUtc(to) - toUtc(from)) / DAY_MS);
}

export function monthOf(date: string): string {
  return date.slice(0, 7);
}

/** Los últimos `count` meses de calendario hasta el de `date`, del más antiguo al más reciente. */
export function lastMonths(date: string, count: number): string[] {
  const [year, month] = date.split('-').map(Number) as [number, number];
  const months: string[] = [];
  for (let offset = count - 1; offset >= 0; offset -= 1) {
    const cursor = new Date(Date.UTC(year, month - 1 - offset, 1));
    months.push(cursor.toISOString().slice(0, 7));
  }
  return months;
}
