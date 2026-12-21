import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { ApiErrorSchema, NarrationSchema } from '@cartera/contracts';
import { buildApp } from '../test/harness.js';

const ranking = { type: 'bar_chart', source: { tool: 'get_top_debtors', args: { limit: 5 } } };

describe('POST /api/v1/narrations', () => {
  it('devuelve la explicación con la forma del contrato y sin caché', async () => {
    const response = await request(buildApp())
      .post('/api/v1/narrations')
      .send({ blocks: [ranking] });
    expect(response.status).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    const narration = NarrationSchema.parse(response.body);
    expect(narration.segments[0]!.spoken).toMatch(/^Quien más te debe es /);
  });

  it('explica la superficie que acaba de armar un turno, a partir de sus fuentes', async () => {
    const app = buildApp();
    const chat = await request(app).post('/api/v1/chat').send({ message: '¿Quién me debe más?' });
    const surface = chat.text
      .split('\n')
      .filter((line) => line.startsWith('data: {'))
      .map((line) => JSON.parse(line.slice(6)) as { type: string; data?: { blocks: unknown[] } })
      .find((event) => event.type === 'data-surface');
    const blocks = (surface!.data!.blocks as Array<{ type: string; source?: unknown }>)
      .filter((block) => block.source)
      .map((block) => ({ type: block.type, source: block.source }));

    const response = await request(app).post('/api/v1/narrations').send({ blocks });
    expect(response.status).toBe(200);
    expect(NarrationSchema.parse(response.body).segments.length).toBeGreaterThan(1);
  });

  it.each([
    ['sin bloques', { blocks: [] }],
    ['un tipo de bloque que no se narra', { blocks: [{ ...ranking, type: 'text' }] }],
    ['una herramienta desconocida', { blocks: [{ type: 'kpi', source: { tool: 'x', args: {} } }] }],
    [
      'argumentos fuera de rango',
      {
        blocks: [{ type: 'bar_chart', source: { tool: 'get_top_debtors', args: { limit: 999 } } }],
      },
    ],
  ])('400 con %s', async (_case, body) => {
    const response = await request(buildApp()).post('/api/v1/narrations').send(body);
    expect(response.status).toBe(400);
    expect(ApiErrorSchema.parse(response.body).errorCode).toBe('bad-params');
  });

  it('405 en un método no admitido', async () => {
    const response = await request(buildApp()).get('/api/v1/narrations');
    expect(response.status).toBe(405);
  });

  it('un origen ajeno no puede pedir narraciones', async () => {
    const response = await request(buildApp())
      .post('/api/v1/narrations')
      .set('origin', 'https://otro-sitio.example')
      .send({ blocks: [ranking] });
    expect(response.status).toBe(403);
  });
});
