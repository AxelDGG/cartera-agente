'use client';

import { useQuery } from '@tanstack/react-query';
import { formatDate, formatDays, formatMoney } from '@/shared/lib/format';
import { cn } from '@/shared/lib/cn';
import { Button } from '@/shared/ui/button';
import { Skeleton } from '@/shared/ui/skeleton';
import { summaryQueryOptions } from './portfolio.api';

function Stat({ label, value, danger }: { label: string; value: string; danger?: boolean }) {
  return (
    <div className="flex flex-col gap-1 bg-card px-4 py-3.5 md:px-5">
      <dt className="text-[0.8125rem] text-muted-foreground">{label}</dt>
      <dd
        className={cn(
          'font-display text-2xl tracking-[-0.02em] tabular-nums md:text-[1.75rem]',
          danger ? 'text-overdue-foreground' : 'text-ink',
        )}
      >
        {value}
      </dd>
    </div>
  );
}

/** Franja fija de indicadores. Se sirve por REST y no depende del agente. */
export function KpiStrip() {
  const { data, isPending, isError, refetch } = useQuery(summaryQueryOptions());

  if (isError) {
    return (
      <p role="alert" className="flex items-center gap-3 text-sm text-subtle">
        No pudimos cargar tus indicadores.
        <Button variant="secondary" size="sm" onClick={() => void refetch()}>
          Reintentar
        </Button>
      </p>
    );
  }

  return (
    <section aria-label="Indicadores de tu cartera" className="flex flex-col gap-2">
      <dl className="grid min-h-[10.5rem] grid-cols-2 gap-px overflow-hidden rounded-2xl bg-border shadow-ring md:min-h-[5.25rem] md:grid-cols-4">
        {isPending ? (
          Array.from({ length: 4 }, (_, index) => (
            <div key={index} className="flex flex-col gap-2 bg-card px-4 py-3.5 md:px-5">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-7 w-32" />
            </div>
          ))
        ) : (
          <>
            <Stat label="Cartera total" value={formatMoney(data.total_receivable)} />
            <Stat label="Vencido" value={formatMoney(data.total_overdue)} danger />
            <Stat label="Vence en 7 días" value={formatMoney(data.due_within_7_days)} />
            <Stat label="Días promedio de cobro" value={formatDays(data.average_days_to_collect)} />
          </>
        )}
      </dl>
      <p className="min-h-5 text-xs text-muted-foreground">
        {data
          ? `${data.open_invoices} facturas con saldo de ${data.customers_with_balance} clientes, al ${formatDate(data.as_of)}.`
          : null}
      </p>
    </section>
  );
}
