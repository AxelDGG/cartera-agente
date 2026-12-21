import request from 'supertest';
import { describe, expect, it } from 'vitest';
import {
  ApiErrorSchema,
  HealthSchema,
  InvoiceListSchema,
  PortfolioSummarySchema,
  SurfaceSchema,
  TurnPartSchema,
} from '@cartera/contracts';
import { buildApp } from '../test/harness.js';

/** Lee los eventos `data:` de una respuesta SSE del AI SDK. */
function parseSse(text: string): Array<Record<string, unknown>> {
  return text
    .split('\n')
    .filter((line) => line.startsWith('data: ') && line !== 'data: [DONE]')
    .map((line) => JSON.parse(line.slice('data: '.length)) as Record<string, unknown>);
}

describe('GET /api/v1/health', () => {
  it('responde con la forma del contrato y un id de petición', async () => {
    const response = await request(buildApp()).get('/api/v1/health');
    expect(response.status).toBe(200);
    expect(HealthSchema.parse(response.body).llm_mode).toBe('scripted');
    expect(response.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
    expect(response.headers['x-powered-by']).toBeUndefined();
  });
});

describe('errores con forma única { error, errorCode }', () => {
  it('404 en una ruta desconocida', async () => {
    const response = await request(buildApp()).get('/api/v1/nada');
    expect(response.status).toBe(404);
    expect(ApiErrorSchema.parse(response.body).errorCode).toBe('not-found');
  });

  it('405 en un método no admitido', async () => {
    const response = await request(buildApp()).delete('/api/v1/health');
    expect(response.status).toBe(405);
    expect(ApiErrorSchema.parse(response.body).errorCode).toBe('method-not-allowed');
  });

  it('400 con mensaje en español cuando falta la pregunta', async () => {
    const response = await request(buildApp()).post('/api/v1/chat').send({ message: '  ' });
    expect(response.status).toBe(400);
    expect(ApiErrorSchema.parse(response.body)).toEqual({
      error: 'Escribe una pregunta.',
      errorCode: 'bad-params',
    });
  });

  it('400 cuando el cuerpo no es JSON', async () => {
    const response = await request(buildApp())
      .post('/api/v1/chat')
      .set('content-type', 'application/json')
      .send('{"message":');
    expect(response.status).toBe(400);
    expect(ApiErrorSchema.parse(response.body).errorCode).toBe('bad-params');
  });

  it('413 cuando el cuerpo excede el límite', async () => {
    const response = await request(buildApp())
      .post('/api/v1/chat')
      .send({ message: 'hola', history: [{ role: 'user', text: 'x'.repeat(20_000) }] });
    expect(response.status).toBe(413);
    expect(ApiErrorSchema.parse(response.body).errorCode).toBe('payload-too-large');
  });

  it('403 a un POST que viene de otro origen', async () => {
    const response = await request(buildApp())
      .post('/api/v1/chat')
      .set('origin', 'https://otro-sitio.example')
      .send({ message: 'hola' });
    expect(response.status).toBe(403);
    expect(ApiErrorSchema.parse(response.body).errorCode).toBe('origin-not-allowed');
  });

  it('429 al pasar el límite de frecuencia, con cabeceras de límite', async () => {
    const app = buildApp({ RATE_LIMIT_PER_MINUTE: '1' });
    await request(app).post('/api/v1/chat').send({ message: 'uno' });
    const response = await request(app).post('/api/v1/chat').send({ message: 'dos' });
    expect(response.status).toBe(429);
    expect(ApiErrorSchema.parse(response.body).errorCode).toBe('rate-limit-exceeded');
    expect(response.headers['ratelimit']).toBeDefined();
  });
});

describe('POST /api/v1/chat', () => {
  it('transmite por SSE una superficie y el cierre del turno que cumplen el contrato', async () => {
    const response = await request(buildApp())
      .post('/api/v1/chat')
      .set('origin', 'http://localhost:3000')
      .send({ message: '¿Quién me debe más?' });

    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toContain('text/event-stream');
    expect(response.headers['cache-control']).toContain('no-transform');

    const events = parseSse(response.text);
    const surface = events.find((event) => event.type === 'data-surface');
    const turn = events.find((event) => event.type === 'data-turn');
    const status = events.find((event) => event.type === 'data-status');

    expect(SurfaceSchema.parse(surface?.data).blocks.length).toBeGreaterThan(0);
    expect(TurnPartSchema.parse(turn?.data).mode).toBe('scripted');
    expect(status?.transient).toBe(true);
  });
});

describe('lecturas REST de la cartera', () => {
  it('GET /portfolio/summary responde con la fecha de hoy en México', async () => {
    const response = await request(buildApp()).get('/api/v1/portfolio/summary');
    expect(response.status).toBe(200);
    expect(PortfolioSummarySchema.parse(response.body).as_of).toBe('2026-12-21');
  });

  it('GET /invoices filtra con parámetros en snake_case y pagina con nextCursor', async () => {
    const app = buildApp();
    const first = await request(app).get('/api/v1/invoices?status=overdue&limit=10');
    expect(first.status).toBe(200);
    const page = InvoiceListSchema.parse(first.body);
    expect(page.rows).toHaveLength(10);
    expect(page.nextCursor).not.toBeNull();

    const second = await request(app).get(
      `/api/v1/invoices?status=overdue&limit=10&cursor=${page.nextCursor}`,
    );
    const nextPage = InvoiceListSchema.parse(second.body);
    expect(nextPage.rows[0]?.invoice_id).not.toBe(page.rows[0]?.invoice_id);
  });

  it('400 con mensaje en español ante un limit fuera de la lista', async () => {
    const response = await request(buildApp()).get('/api/v1/invoices?limit=7');
    expect(response.status).toBe(400);
    expect(ApiErrorSchema.parse(response.body)).toEqual({
      error: 'limit debe ser 10, 20, 30, 50 o 100.',
      errorCode: 'bad-params',
    });
  });

  it('400 ante un cursor que no es válido', async () => {
    const response = await request(buildApp()).get('/api/v1/invoices?cursor=!!!');
    expect(response.status).toBe(400);
    expect(ApiErrorSchema.parse(response.body).errorCode).toBe('bad-params');
  });
});
