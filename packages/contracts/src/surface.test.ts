import { describe, expect, it } from 'vitest';
import {
  BlockSpecSchema,
  CreateReminderBodySchema,
  SurfaceSpecSchema,
  findPlaceholders,
  hasLooseDigits,
} from './surface.js';

describe('regla de dígitos', () => {
  it('acepta texto sin cifras', () => {
    expect(hasLooseDigits('Tu cartera vencida se concentra en pocos clientes.')).toBe(false);
  });

  it('acepta cifras solo dentro de marcadores', () => {
    expect(hasLooseDigits('Tienes {{d1.total_overdue}} vencido.')).toBe(false);
  });

  it('detecta dígitos sueltos junto a un marcador', () => {
    expect(hasLooseDigits('Tienes {{d1.total_overdue}} en 12 facturas.')).toBe(true);
  });

  it('extrae referencia y campo de cada marcador', () => {
    expect(findPlaceholders('{{d1.total_overdue}} y {{ d2.top_share }}')).toEqual([
      { raw: '{{d1.total_overdue}}', ref: 'd1', field: 'total_overdue' },
      { raw: '{{ d2.top_share }}', ref: 'd2', field: 'top_share' },
    ]);
  });
});

describe('SurfaceSpec', () => {
  it('rechaza un bloque fuera del catálogo', () => {
    expect(BlockSpecSchema.safeParse({ type: 'iframe', src: 'https://example.com' }).success).toBe(
      false,
    );
  });

  it('rechaza una métrica que no existe', () => {
    const result = BlockSpecSchema.safeParse({ type: 'kpi', data_ref: 'd1', metric: 'revenue' });
    expect(result.success).toBe(false);
  });

  it('rechaza referencias con forma libre', () => {
    const result = BlockSpecSchema.safeParse({ type: 'bar_chart', data_ref: 'invoices[0]' });
    expect(result.success).toBe(false);
  });

  it('acepta una superficie plana válida y aplica valores por defecto', () => {
    const spec = SurfaceSpecSchema.parse({
      title: 'Quién te debe más',
      blocks: [
        { type: 'kpi', data_ref: 'd1', metric: 'top_share' },
        { type: 'invoice_table', data_ref: 'd2' },
      ],
    });
    expect(spec.blocks[1]).toEqual({ type: 'invoice_table', data_ref: 'd2', row_action: null });
  });
});

describe('CreateReminderBodySchema', () => {
  it('solo acepta identificadores y plantilla: ni texto ni montos del cliente', () => {
    const parsed = CreateReminderBodySchema.parse({
      customer_id: 7,
      invoice_ids: [101, 102],
      template_id: 'friendly',
      message: 'Texto inyectado',
      amount_total: 1,
    });
    expect(parsed).toEqual({ customer_id: 7, invoice_ids: [101, 102], template_id: 'friendly' });
  });

  it('responde en español cuando falta la factura', () => {
    const result = CreateReminderBodySchema.safeParse({
      customer_id: 7,
      invoice_ids: [],
      template_id: 'friendly',
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe('Indica al menos una factura.');
  });
});
