import { ReminderSchema, type CreateReminderBody } from '@cartera/contracts';
import { request } from '@/shared/api/http';

export const remindersApi = {
  /**
   * `idempotencyKey` se genera una vez al abrir el diálogo, no por clic: un doble clic o un
   * reintento devuelven el mismo recordatorio.
   */
  create: ({ body, idempotencyKey }: { body: CreateReminderBody; idempotencyKey: string }) =>
    request('/reminders', ReminderSchema, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'idempotency-key': idempotencyKey },
      body: JSON.stringify(body),
    }),
};
