import type { Reminder } from '@cartera/contracts';
import type { RequestContext } from '../context.js';

/**
 * Puerto de escritura, separado del de lectura. Hoy el envío es simulado y solo deja la línea
 * de auditoría; mañana lo implementa una tabla o el proveedor de WhatsApp sin tocar la ruta.
 */
export interface ReminderOutbox {
  record(ctx: RequestContext, reminder: Reminder): Promise<void>;
}

export function createSimulatedOutbox(
  log: (entry: Record<string, unknown>) => void,
): ReminderOutbox {
  return {
    async record(ctx, reminder) {
      log({
        event: 'reminder_simulated',
        request_id: ctx.request_id,
        company_id: ctx.company_id,
        reminder_id: reminder.reminder_id,
        customer_id: reminder.customer_id,
        invoice_ids: reminder.invoice_ids,
        template_id: reminder.template_id,
        amount_total: reminder.amount_total,
      });
    },
  };
}
