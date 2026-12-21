'use client';

import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  useReactTable,
  type SortingState,
} from '@tanstack/react-table';
import { MessageCircle } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { InvoiceRow } from '@cartera/contracts';
import { cn } from '@/shared/lib/cn';
import { formatDate, formatDueIn, formatMoney, formatMoneyExact } from '@/shared/lib/format';
import { Button } from '@/shared/ui/button';
import { StatusPill } from '@/shared/ui/status-pill';
import { SortButton, Table, Td, Th, ariaSort } from '@/shared/ui/table';
import { enterDelay } from '../enter';
import type { BlockProps } from '../types';

const column = createColumnHelper<InvoiceRow>();
const folio = (row: InvoiceRow) => `${row.series}-${row.invoice_num}`;

export function InvoiceTableBlock({
  block,
  onAction,
  disabled,
  entrance,
}: BlockProps<'invoice_table'>) {
  const [sorting, setSorting] = useState<SortingState>([]);
  const rowAction = block.row_action;

  const columns = useMemo(
    () => [
      column.accessor('customer_display_name', {
        header: 'Cliente',
        enableSorting: false,
        // Toma el ancho sobrante y deja truncar el nombre: sin esto la tabla desborda en móvil.
        meta: { className: 'w-full max-w-0' },
        cell: ({ row }) => (
          <div className="min-w-0">
            <p className="truncate font-medium text-ink">{row.original.customer_display_name}</p>
            <p className="truncate text-xs text-muted-foreground">
              <span className="md:hidden">{folio(row.original)} · </span>
              <span className="md:hidden">{formatDueIn(row.original.days_until_due)}</span>
              <span className="hidden md:inline">{row.original.customer_tax_id}</span>
            </p>
          </div>
        ),
      }),
      column.accessor((row) => folio(row), {
        id: 'folio',
        header: 'Folio',
        enableSorting: false,
        meta: { className: 'hidden md:table-cell' },
        cell: (info) => (
          <span className="whitespace-nowrap text-subtle tabular-nums">{info.getValue()}</span>
        ),
      }),
      column.accessor('date_due', {
        header: 'Vence',
        meta: { className: 'hidden md:table-cell' },
        cell: ({ row }) => (
          <div>
            <p className="whitespace-nowrap text-ink">{formatDate(row.original.date_due)}</p>
            <p className="text-xs whitespace-nowrap text-muted-foreground">
              {formatDueIn(row.original.days_until_due)}
            </p>
          </div>
        ),
      }),
      column.accessor('amount_remaining', {
        header: 'Saldo',
        meta: { className: 'text-right', align: 'right' },
        cell: ({ row }) => (
          <div className="flex flex-col items-end gap-1">
            <span className="font-medium whitespace-nowrap text-ink tabular-nums">
              {formatMoneyExact(row.original.amount_remaining)}
            </span>
            <span className="md:hidden">
              <StatusPill status={row.original.collection_status} />
            </span>
          </div>
        ),
      }),
      column.accessor('collection_status', {
        header: 'Estado',
        enableSorting: false,
        meta: { className: 'hidden md:table-cell' },
        cell: (info) => <StatusPill status={info.getValue()} />,
      }),
    ],
    [],
  );

  // TanStack Table devuelve funciones que el compilador de React no puede memoizar; el propio
  // compilador omite este componente, que es el comportamiento correcto.
  // eslint-disable-next-line react-hooks/incompatible-library
  const table = useReactTable({
    data: block.rows,
    columns,
    state: { sorting },
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });

  if (block.rows.length === 0) {
    return (
      <div className="rounded-2xl bg-card px-5 py-8 text-center shadow-ring">
        <p className="font-medium text-ink">{block.title}</p>
        <p className="text-sm text-muted-foreground">No hay facturas con ese criterio.</p>
      </div>
    );
  }

  const shown = block.rows.length;
  return (
    <div className="overflow-hidden rounded-2xl bg-card shadow-ring">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 px-5 pt-4 pb-2">
        <h3 className="font-sans text-[1.0625rem] font-medium tracking-[-0.02em] text-ink">
          {block.title}
        </h3>
        <p className="text-xs text-muted-foreground">
          {block.total_count === shown
            ? `${shown} facturas`
            : `Las primeras ${shown} de ${block.total_count} facturas`}{' '}
          · {formatMoney(block.total_remaining)}
        </p>
      </div>
      <Table>
        <thead>
          {table.getHeaderGroups().map((group) => (
            <tr key={group.id}>
              {group.headers.map((header) => {
                const meta = header.column.columnDef.meta as
                  { className?: string; align?: 'right' } | undefined;
                const direction = header.column.getIsSorted();
                return (
                  <Th
                    key={header.id}
                    className={meta?.className}
                    aria-sort={header.column.getCanSort() ? ariaSort(direction) : undefined}
                  >
                    {header.column.getCanSort() ? (
                      <SortButton
                        direction={direction}
                        align={meta?.align}
                        onClick={() => header.column.toggleSorting()}
                      >
                        {flexRender(header.column.columnDef.header, header.getContext())}
                      </SortButton>
                    ) : (
                      flexRender(header.column.columnDef.header, header.getContext())
                    )}
                  </Th>
                );
              })}
              {rowAction ? (
                <Th className="w-px">
                  <span className="sr-only">Acciones</span>
                </Th>
              ) : null}
            </tr>
          ))}
        </thead>
        <tbody>
          {table.getRowModel().rows.map((row, index) => (
            <tr
              key={row.id}
              className={cn(
                'transition-colors hover:bg-row-hover',
                entrance === 'build' && 'enter',
              )}
              style={entrance === 'build' ? enterDelay(Math.min(index, 12) * 40 + 250) : undefined}
            >
              {row.getVisibleCells().map((cell) => (
                <Td
                  key={cell.id}
                  className={cn(
                    (cell.column.columnDef.meta as { className?: string } | undefined)?.className,
                  )}
                >
                  {flexRender(cell.column.columnDef.cell, cell.getContext())}
                </Td>
              ))}
              {rowAction ? (
                <Td className="w-px">
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={disabled}
                    className="h-10 w-10 px-0 md:h-8 md:w-auto md:px-3"
                    aria-label={`Preparar recordatorio para ${row.original.customer_display_name}`}
                    onClick={() =>
                      onAction({
                        type: 'ask',
                        prompt: `Prepárale un recordatorio a ${row.original.customer_display_name}`,
                      })
                    }
                  >
                    <MessageCircle aria-hidden />
                    <span className="hidden md:inline">Preparar recordatorio</span>
                  </Button>
                </Td>
              ) : null}
            </tr>
          ))}
        </tbody>
      </Table>
    </div>
  );
}
