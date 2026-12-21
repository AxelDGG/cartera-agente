import { CircleCheck, Clock, TriangleAlert } from 'lucide-react';
import type { CollectionStatus } from '@cartera/contracts';
import { cn } from '@/shared/lib/cn';

const STATUS = {
  paid: { label: 'Pagado', className: 'bg-paid text-paid-foreground', Icon: CircleCheck },
  overdue: {
    label: 'Vencido',
    className: 'bg-overdue text-overdue-foreground',
    Icon: TriangleAlert,
  },
  partial: { label: 'Pago parcial', className: 'bg-partial text-partial-foreground', Icon: Clock },
  pending: {
    label: 'Por vencer',
    className: 'bg-pending text-pending-foreground ring-1 ring-border ring-inset',
    Icon: Clock,
  },
} as const satisfies Record<CollectionStatus, unknown>;

export function StatusPill({ status }: { status: CollectionStatus }) {
  const { label, className, Icon } = STATUS[status];
  return (
    <span
      data-slot="badge"
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[0.8125rem] leading-5 font-medium whitespace-nowrap',
        className,
      )}
    >
      <Icon aria-hidden className="size-3.5" />
      {label}
    </span>
  );
}
