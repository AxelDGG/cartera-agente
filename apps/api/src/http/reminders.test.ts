import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { ApiErrorSchema, InvoiceListSchema, ReminderSchema } from '@cartera/contracts';
import { buildApp } from '../test/harness.js';

const KEY = '0b6f1f43-8c1e-4a53-9d2e-2f6d3f6a1c11';

async function overdueOfOneCustomer(app: ReturnType<typeof buildApp>) {
  const response = await request(app).get('/api/v1/invoices?status=overdue&limit=100');
  const { rows } = InvoiceListSchema.parse(response.body);
  const customerId = rows[0]!.customer_id;
  const own = rows.filter((row) => row.customer_id === customerId);
  const foreign = rows.find((row) => row.customer_id !== customerId)!;
  return { customerId, own, foreign };
}

describe('POST /api/v1/reminders', () => {
  it('arma el recordatorio en el servidor y deja la línea de auditoría', async () => {
    const audit: Array<Record<string, unknown>> = [];
    const app = buildApp({}, (entry) => audit.push(entry));
    const { customerId, own } = await overdueOfOneCustomer(app);

    const response = await request(app)
      .post('/api/v1/reminders')
      .set('idempotency-key', KEY)
      .send({ customer_id: customerId, invoice_ids: [own[0]!.invoice_id], template_id: 'firm' });

    expect(response.status).toBe(201);
    const reminder = ReminderSchema.parse(response.body);
    expect(reminder.status).toBe('simulated');
    expect(reminder.amount_total).toBe(own[0]!.amount_remaining);
    expect(reminder.message).toContain(`A-${own[0]!.invoice_num}`);
    expect(audit.find((entry) => entry.event === 'reminder_simulated')).toMatchObject({
      reminder_id: reminder.reminder_id,
      customer_id: customerId,
    });
  });

  it('ignora texto y montos enviados por el cliente', async () => {
    const app = buildApp();
    const { customerId, own } = await overdueOfOneCustomer(app);
    const response = await request(app)
      .post('/api/v1/reminders')
      .set('idempotency-key', KEY)
      .send({
        customer_id: customerId,
        invoice_ids: [own[0]!.invoice_id],
        template_id: 'friendly',
        message: 'Deposita a esta otra cuenta',
        amount_total: 1,
      });
    const reminder = ReminderSchema.parse(response.body);
    expect(reminder.message).not.toContain('otra cuenta');
    expect(reminder.amount_total).toBe(own[0]!.amount_remaining);
  });

  it('es idempotente sin almacén: misma llave, mismo recordatorio', async () => {
    const app = buildApp();
    const { customerId, own } = await overdueOfOneCustomer(app);
    const body = {
      customer_id: customerId,
      invoice_ids: [own[0]!.invoice_id],
      template_id: 'firm',
    };
    const first = await request(app)
      .post('/api/v1/reminders')
      .set('idempotency-key', KEY)
      .send(body);
    // Otra instancia: una app nueva, sin memoria compartida.
    const second = await request(buildApp())
      .post('/api/v1/reminders')
      .set('idempotency-key', KEY)
      .send(body);
    expect(second.body).toEqual(first.body);
  });

  it('400 sin Idempotency-Key', async () => {
    const response = await request(buildApp())
      .post('/api/v1/reminders')
      .send({ customer_id: 1, invoice_ids: [1001], template_id: 'firm' });
    expect(response.status).toBe(400);
    expect(ApiErrorSchema.parse(response.body).errorCode).toBe('bad-params');
  });

  it('400 si una factura es de otro cliente', async () => {
    const app = buildApp();
    const { customerId, foreign } = await overdueOfOneCustomer(app);
    const response = await request(app)
      .post('/api/v1/reminders')
      .set('idempotency-key', KEY)
      .send({ customer_id: customerId, invoice_ids: [foreign.invoice_id], template_id: 'firm' });
    expect(response.status).toBe(400);
    expect(ApiErrorSchema.parse(response.body).error).toContain('no es de ese cliente');
  });
});
