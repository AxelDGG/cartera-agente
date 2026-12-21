import { describe, expect, it } from 'vitest';
import {
  roundSignificant,
  spokenCount,
  spokenDate,
  spokenDays,
  spokenInteger,
  spokenMoney,
  spokenPercent,
} from './spoken.js';

describe('spokenInteger', () => {
  it.each([
    [0, 'cero'],
    [1, 'uno'],
    [16, 'dieciséis'],
    [21, 'veintiuno'],
    [22, 'veintidós'],
    [31, 'treinta y uno'],
    [100, 'cien'],
    [101, 'ciento uno'],
    [200, 'doscientos'],
    [999, 'novecientos noventa y nueve'],
    [1_000, 'mil'],
    [2_000, 'dos mil'],
    [21_000, 'veintiún mil'],
    [100_000, 'cien mil'],
    [101_000, 'ciento un mil'],
    [1_000_000, 'un millón'],
    [1_250_000, 'un millón doscientos cincuenta mil'],
    [2_000_000, 'dos millones'],
    [21_000_000, 'veintiún millones'],
    [1_200_000_000, 'mil doscientos millones'],
  ])('%d → %s', (value, words) => {
    expect(spokenInteger(value)).toBe(words);
  });

  it('concuerda con lo que se cuenta', () => {
    expect(spokenInteger(1, { beforeNoun: true })).toBe('un');
    expect(spokenInteger(21, { beforeNoun: true })).toBe('veintiún');
    expect(spokenInteger(21, { beforeNoun: true, gender: 'f' })).toBe('veintiuna');
    expect(spokenInteger(31, { beforeNoun: true, gender: 'f' })).toBe('treinta y una');
    expect(spokenInteger(200, { gender: 'f' })).toBe('doscientas');
    expect(spokenInteger(21_000, { beforeNoun: true, gender: 'f' })).toBe('veintiún mil');
  });
});

describe('spokenMoney', () => {
  it.each([
    [1_670_939, 'casi un millón setecientos mil pesos'],
    [2_628_937, 'poco más de dos millones seiscientos mil pesos'],
    [11_031_815, 'once millones de pesos'],
    [2_000_000, 'dos millones de pesos'],
    [740_210.4, 'setecientos cuarenta mil pesos'],
    [758_900, 'setecientos sesenta mil pesos'],
    [744_000, 'poco más de setecientos cuarenta mil pesos'],
    [85_000, 'ochenta y cinco mil pesos'],
    [1_000, 'mil pesos'],
    [99.4, 'noventa y nueve pesos'],
    [1, 'un peso'],
    [0, 'cero pesos'],
    [-430_000, 'cuatrocientos treinta mil pesos'],
  ])('%d → %s', (value, words) => {
    expect(spokenMoney(value)).toBe(words);
  });

  it('el matiz dice hacia dónde se redondeó', () => {
    for (const value of [1_234, 98_765, 123_456.78, 4_449_999, 87_654_321]) {
      const rounded = roundSignificant(Math.round(value), 2);
      const spoken = spokenMoney(value);
      if (rounded > value * 1.005) expect(spoken.startsWith('casi ')).toBe(true);
      else if (rounded < value * 0.995) expect(spoken.startsWith('poco más de ')).toBe(true);
      else expect(spoken).not.toMatch(/^(casi|poco)/);
    }
  });

  it('lo hablado nunca lleva dígitos', () => {
    for (let value = 1; value < 50_000_000; value = Math.round(value * 1.37 + 3)) {
      expect(spokenMoney(value)).not.toMatch(/\d/);
    }
  });
});

describe('porcentajes, días, conteos y fechas', () => {
  it('redondea a enteros y lo dice', () => {
    expect(spokenPercent(0.525)).toBe('casi el cincuenta y tres por ciento');
    expect(spokenPercent(0.523)).toBe('poco más del cincuenta y dos por ciento');
    expect(spokenPercent(0.39)).toBe('el treinta y nueve por ciento');
    expect(spokenPercent(0.21)).toBe('el veintiún por ciento');
    expect(spokenDays(34.2)).toBe('treinta y cuatro días');
    expect(spokenDays(1)).toBe('un día');
    expect(spokenDays(41.6)).toBe('casi cuarenta y dos días');
  });

  it('cuenta con género y número', () => {
    expect(spokenCount(1, 'factura', 'facturas', 'f')).toBe('una factura');
    expect(spokenCount(8, 'factura', 'facturas', 'f')).toBe('ocho facturas');
    expect(spokenCount(21, 'cliente', 'clientes', 'm')).toBe('veintiún clientes');
    expect(spokenCount(0, 'factura', 'facturas', 'f')).toBe('cero facturas');
  });

  it('dice las fechas como se dicen', () => {
    expect(spokenDate('2026-12-23')).toBe('veintitrés de diciembre');
    expect(spokenDate('2027-01-01')).toBe('primero de enero');
  });
});
