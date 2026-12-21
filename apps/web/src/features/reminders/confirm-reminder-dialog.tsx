'use client';

import { AlertDialog } from '@base-ui/react/alert-dialog';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import type { CreateReminderBody, Reminder, ReminderDraft } from '@cartera/contracts';
import { formatMoneyExact } from '@/shared/lib/format';
import { Button } from '@/shared/ui/button';
import { remindersApi } from './reminders.api';

export interface ReminderRequest {
  readonly payload: CreateReminderBody;
  readonly draft: ReminderDraft;
}

interface Props {
  readonly request: ReminderRequest;
  readonly onClose: () => void;
  readonly onSent: (reminder: Reminder) => void;
}

/**
 * Confirmación de una acción con efecto. Nada se envía sin este clic, y lo que se muestra
 * como enviado es lo que respondió el servidor: no hay actualización optimista.
 *
 * Se monta una instancia por solicitud, así la llave de idempotencia nace al abrir el diálogo
 * y es la misma en un doble clic o en un reintento.
 */
export function ConfirmReminderDialog({ request, onClose, onSent }: Props) {
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const mutation = useMutation({
    mutationFn: remindersApi.create,
    onSuccess: (reminder) => {
      onSent(reminder);
      onClose();
    },
  });

  const { draft } = request;
  const count = draft.invoice_ids.length;

  return (
    <AlertDialog.Root
      open
      onOpenChange={(open) => {
        if (!open && !mutation.isPending) onClose();
      }}
    >
      <AlertDialog.Portal>
        <AlertDialog.Backdrop className="fixed inset-0 z-50 bg-[var(--overlay)]" />
        <AlertDialog.Popup className="fixed top-1/2 left-1/2 z-50 flex w-[calc(100vw-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 flex-col gap-4 rounded-2xl bg-popover p-6 shadow-ring outline-none">
          <AlertDialog.Title className="font-display text-2xl tracking-[-0.02em] text-ink">
            ¿Enviar el recordatorio?
          </AlertDialog.Title>
          <AlertDialog.Description className="text-[0.9375rem] text-subtle">
            Se enviará por WhatsApp a {draft.customer_display_name} por{' '}
            <span className="font-medium whitespace-nowrap text-ink">
              {formatMoneyExact(draft.amount_total)}
            </span>{' '}
            ({count === 1 ? '1 factura' : `${count} facturas`}). En esta demo el envío es simulado.
          </AlertDialog.Description>

          {mutation.isError ? (
            <p role="alert" className="text-sm text-overdue-foreground">
              {mutation.error.message}
            </p>
          ) : null}

          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <AlertDialog.Close
              disabled={mutation.isPending}
              render={<Button variant="secondary">Cancelar</Button>}
            />
            <Button
              disabled={mutation.isPending}
              onClick={() => mutation.mutate({ body: request.payload, idempotencyKey })}
            >
              {mutation.isPending ? 'Enviando…' : mutation.isError ? 'Reintentar' : 'Sí, enviar'}
            </Button>
          </div>
        </AlertDialog.Popup>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
