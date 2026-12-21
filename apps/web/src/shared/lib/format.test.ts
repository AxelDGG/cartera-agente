import { describe, expect, it } from 'vitest';
import {
  formatDate,
  formatDueIn,
  formatMoney,
  formatMoneyCompact,
  formatMoneyExact,
  formatMonth,
  formatPercent,
} from './format';
import { chartFileName } from './save-chart';

describe('formato para México', () => {
  it('pesos sin y con centavos', () => {
    expect(formatMoney(12000)).toBe('$12,000');
    expect(formatMoney(1670938.95)).toBe('$1,670,939');
    expect(formatMoneyExact(839868.83)).toBe('$839,868.83');
  });

  it('pesos compactos para ejes, con el símbolo al frente', () => {
    expect(formatMoneyCompact(1_670_938.95)).toBe('$1.7 M');
    expect(formatMoneyCompact(758_973.75)).toBe('$759 k');
    expect(formatMoneyCompact(950)).toBe('$950');
  });

  it('fechas cortas sin corrimiento por zona horaria', () => {
    expect(formatDate('2026-12-30')).toBe('30 dic 2026');
    expect(formatDate('2026-01-01')).toBe('1 ene 2026');
    expect(formatMonth('2026-07')).toBe('jul');
  });

  it('porcentaje a partir de una proporción', () => {
    expect(formatPercent(0.5249)).toBe('52.5 %');
  });

  it('vencimiento en palabras', () => {
    expect(formatDueIn(0)).toBe('Vence hoy');
    expect(formatDueIn(1)).toBe('Vence mañana');
    expect(formatDueIn(4)).toBe('Vence en 4 días');
    expect(formatDueIn(-1)).toBe('Venció ayer');
    expect(formatDueIn(-24)).toBe('Venció hace 24 días');
  });
});

describe('nombre de archivo al guardar una gráfica', () => {
  it('quita acentos y símbolos y añade la fecha', () => {
    expect(chartFileName('Antigüedad de saldos', '2026-12-21')).toBe(
      'antiguedad-de-saldos-2026-12-21.png',
    );
    expect(chartFileName('Cobrado y facturado por mes', '2026-12-21')).toBe(
      'cobrado-y-facturado-por-mes-2026-12-21.png',
    );
  });

  it('nunca queda vacío', () => {
    expect(chartFileName('¿¡!?', '2026-12-21')).toBe('grafica-2026-12-21.png');
  });
});
