import type { BlockOf, BlockType, ReminderDraft, SurfaceAction } from '@cartera/contracts';

export type OnAction = (action: SurfaceAction) => void;

export interface BlockProps<Type extends BlockType> {
  readonly block: BlockOf<Type>;
  readonly onAction: OnAction;
  /** Recordatorios ya enviados en esta sesión, por `reminderKey`. */
  readonly sentReminders: ReadonlySet<string>;
  readonly disabled: boolean;
}

/** Identidad de un recordatorio: mismo cliente, mismas facturas y misma plantilla. */
export function reminderKey(
  draft: Pick<ReminderDraft, 'customer_id' | 'invoice_ids' | 'template_id'>,
): string {
  return `${draft.customer_id}:${[...draft.invoice_ids].sort((a, b) => a - b).join(',')}:${draft.template_id}`;
}
