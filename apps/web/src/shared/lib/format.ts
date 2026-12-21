/** Formato para México. El dinero llega del API como número; aquí solo se presenta. */

const LOCALE = 'es-MX';

const pesos = new Intl.NumberFormat(LOCALE, {
  style: 'currency',
  currency: 'MXN',
  maximumFractionDigits: 0,
});

const pesosExact = new Intl.NumberFormat(LOCALE, {
  style: 'currency',
  currency: 'MXN',
  minimumFractionDigits: 2,
});

const oneDecimal = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 1 });
const shortDate = new Intl.DateTimeFormat(LOCALE, {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});
const monthLabel = new Intl.DateTimeFormat(LOCALE, { month: 'short', timeZone: 'UTC' });

/** `$12,000`: pesos sin centavos, para indicadores y gráficas. */
export const formatMoney = (value: number) => pesos.format(value);

/** `$12,000.50`: pesos con centavos, para tablas y documentos. */
export const formatMoneyExact = (value: number) => pesosExact.format(value);

export const formatPercent = (value: number) => `${oneDecimal.format(value * 100)} %`;
export const formatDays = (value: number) => `${oneDecimal.format(value)} días`;

/** `30 dic 2026` a partir de `YYYY-MM-DD`, sin corrimiento por zona horaria. */
export const formatDate = (date: string) =>
  shortDate.format(new Date(`${date}T00:00:00Z`)).replace('.', '');

/** `dic` a partir de `YYYY-MM`. */
export const formatMonth = (month: string) =>
  monthLabel.format(new Date(`${month}-01T00:00:00Z`)).replace('.', '');

/** Formato compacto propio para ejes (`$1.2 M`, `$850 k`): el de `Intl` invierte el símbolo. */
export function formatMoneyCompact(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 1_000_000) return `$${oneDecimal.format(value / 1_000_000)} M`;
  if (abs >= 1_000) return `$${Math.round(value / 1_000)} k`;
  return `$${Math.round(value)}`;
}

export function formatDueIn(days: number): string {
  if (days === 0) return 'Vence hoy';
  if (days === 1) return 'Vence mañana';
  if (days > 1) return `Vence en ${days} días`;
  return days === -1 ? 'Venció ayer' : `Venció hace ${Math.abs(days)} días`;
}
