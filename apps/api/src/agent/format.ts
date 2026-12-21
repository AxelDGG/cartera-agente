/** Formato en español de México para textos que arma el servidor (títulos, descripciones). */

const pesos = new Intl.NumberFormat('es-MX', {
  style: 'currency',
  currency: 'MXN',
  maximumFractionDigits: 0,
});

const integer = new Intl.NumberFormat('es-MX', { maximumFractionDigits: 0 });
const oneDecimal = new Intl.NumberFormat('es-MX', { maximumFractionDigits: 1 });

export const formatMoney = (value: number) => pesos.format(value);
export const formatCount = (value: number) => integer.format(value);
export const formatDays = (value: number) => `${oneDecimal.format(value)} días`;
export const formatPercent = (value: number) => `${oneDecimal.format(value * 100)} %`;

const dayMonth = new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'long', timeZone: 'UTC' });

/** `23 de diciembre` a partir de `YYYY-MM-DD`. */
export const formatDayMonth = (date: string) => dayMonth.format(new Date(`${date}T00:00:00Z`));

export type ValueFormat = 'money' | 'count' | 'days' | 'percent';

export function formatValue(value: number, format: ValueFormat): string {
  switch (format) {
    case 'money':
      return formatMoney(value);
    case 'count':
      return formatCount(value);
    case 'days':
      return formatDays(value);
    case 'percent':
      return formatPercent(value);
  }
}
