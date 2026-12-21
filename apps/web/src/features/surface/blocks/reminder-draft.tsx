import { CircleCheck, MessageCircle } from 'lucide-react';
import { formatDate, formatMoneyExact } from '@/shared/lib/format';
import { Button } from '@/shared/ui/button';
import { InitialsAvatar } from '@/shared/ui/initials-avatar';
import { reminderKey, type BlockProps } from '../types';

/** Acción sugerida: el borrador que armó el servidor y la decisión, que es de la persona. */
export function ReminderDraftBlock({
  block,
  onAction,
  sentReminders,
  disabled,
}: BlockProps<'reminder_draft'>) {
  const { draft } = block;
  const sent = sentReminders.has(reminderKey(draft));
  const otherTone = draft.template_id === 'firm' ? 'amable' : 'firme';
  const count = draft.invoice_ids.length;

  return (
    <div className="max-w-2xl overflow-hidden rounded-2xl bg-card shadow-ring">
      <div className="flex items-center gap-3 px-5 py-4">
        <InitialsAvatar id={draft.customer_id} name={draft.customer_display_name} />
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium text-ink">{draft.customer_display_name}</p>
          <p className="truncate text-xs text-muted-foreground">{draft.customer_tax_id}</p>
        </div>
        <div className="text-right">
          <p className="font-medium whitespace-nowrap text-ink tabular-nums">
            {formatMoneyExact(draft.amount_total)}
          </p>
          <p className="text-xs whitespace-nowrap text-muted-foreground">
            {count === 1 ? '1 factura' : `${count} facturas`} · desde el{' '}
            {formatDate(draft.oldest_date_due)}
          </p>
        </div>
      </div>

      <div className="mx-2 mb-2 flex flex-col gap-3 rounded-xl bg-partial p-3">
        <p className="px-1 text-[0.8125rem] font-medium text-partial-foreground">
          {sent ? 'Aprobado por ti' : 'Requiere tu aprobación'}
        </p>
        <div className="flex flex-col gap-3 rounded-lg bg-card p-4 shadow-ring">
          <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
            <MessageCircle aria-hidden className="size-3.5" />
            Mensaje de WhatsApp
          </p>
          <p className="text-[0.9375rem] whitespace-pre-line text-ink">{draft.message}</p>

          {sent ? (
            <p
              role="status"
              className="flex items-center gap-2 text-sm font-medium text-paid-foreground"
            >
              <CircleCheck aria-hidden className="size-4 text-paid-icon" />
              Recordatorio enviado. Es una simulación: no salió ningún mensaje real.
            </p>
          ) : (
            <div className="flex flex-col gap-2 sm:flex-row">
              <Button
                className="sm:flex-1"
                disabled={disabled}
                onClick={() =>
                  onAction({
                    type: 'mutation',
                    name: 'create_reminder',
                    payload: {
                      customer_id: draft.customer_id,
                      invoice_ids: draft.invoice_ids,
                      template_id: draft.template_id,
                    },
                  })
                }
              >
                Enviar recordatorio
              </Button>
              <Button
                variant="secondary"
                disabled={disabled}
                onClick={() =>
                  onAction({
                    type: 'ask',
                    prompt:
                      otherTone === 'firme'
                        ? `Prepárale un recordatorio firme a ${draft.customer_display_name}`
                        : `Prepárale un recordatorio a ${draft.customer_display_name}`,
                  })
                }
              >
                Cambiar a tono {otherTone}
              </Button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
