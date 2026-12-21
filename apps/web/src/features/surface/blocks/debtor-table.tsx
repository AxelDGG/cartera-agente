import { cn } from '@/shared/lib/cn';
import { formatMoneyExact } from '@/shared/lib/format';
import { InitialsAvatar } from '@/shared/ui/initials-avatar';
import { Table, Td, Th } from '@/shared/ui/table';
import { enterDelay } from '../enter';
import type { BlockProps } from '../types';

export function DebtorTableBlock({ block, entrance }: BlockProps<'debtor_table'>) {
  if (block.rows.length === 0) {
    return (
      <p className="rounded-2xl bg-card px-5 py-8 text-center text-sm text-muted-foreground shadow-ring">
        Nadie te debe. No hay saldos pendientes.
      </p>
    );
  }
  return (
    <div className="overflow-hidden rounded-2xl bg-card shadow-ring">
      <h3 className="px-5 pt-4 pb-2 font-sans text-[1.0625rem] font-medium tracking-[-0.02em] text-ink">
        {block.title}
      </h3>
      <Table>
        <thead>
          <tr>
            <Th>Cliente</Th>
            <Th className="text-right">Saldo</Th>
            <Th className="hidden text-right md:table-cell">Vencido</Th>
            <Th className="hidden text-right md:table-cell">Mayor atraso</Th>
            <Th className="hidden text-right md:table-cell">Facturas</Th>
          </tr>
        </thead>
        <tbody>
          {block.rows.map((row, index) => (
            <tr
              key={row.customer_id}
              className={cn(
                'transition-colors hover:bg-row-hover',
                entrance === 'build' && 'enter',
              )}
              style={entrance === 'build' ? enterDelay(Math.min(index, 12) * 40 + 250) : undefined}
            >
              <Td className="w-full max-w-0">
                <div className="flex min-w-0 items-center gap-3">
                  <InitialsAvatar
                    id={row.customer_id}
                    name={row.display_name}
                    className="hidden sm:grid"
                  />
                  <div className="min-w-0">
                    <p className="truncate font-medium text-ink">{row.display_name}</p>
                    <p className="truncate text-xs text-muted-foreground">{row.tax_id}</p>
                  </div>
                </div>
              </Td>
              <Td className="text-right whitespace-nowrap tabular-nums">
                <p className="font-medium text-ink">{formatMoneyExact(row.amount_remaining)}</p>
                {/* En móvil el vencido va bajo el saldo; desde 768 px tiene su columna. */}
                <p
                  className={cn(
                    'text-xs md:hidden',
                    row.amount_overdue > 0 ? 'text-overdue-foreground' : 'text-muted-foreground',
                  )}
                >
                  {row.amount_overdue > 0
                    ? `${formatMoneyExact(row.amount_overdue)} vencido`
                    : 'Al corriente'}
                </p>
              </Td>
              <Td
                className={cn(
                  'hidden text-right whitespace-nowrap tabular-nums md:table-cell',
                  row.amount_overdue > 0 ? 'text-overdue-foreground' : 'text-muted-foreground',
                )}
              >
                {row.amount_overdue > 0 ? formatMoneyExact(row.amount_overdue) : 'Al corriente'}
              </Td>
              <Td className="hidden text-right whitespace-nowrap text-subtle tabular-nums md:table-cell">
                {row.oldest_days_overdue > 0 ? `${row.oldest_days_overdue} días` : '—'}
              </Td>
              <Td className="hidden text-right text-subtle tabular-nums md:table-cell">
                {row.open_invoices}
              </Td>
            </tr>
          ))}
        </tbody>
      </Table>
    </div>
  );
}
