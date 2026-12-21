import { ArrowDown, ArrowUp, ChevronsUpDown } from 'lucide-react';
import type { HTMLAttributes, ReactNode, TdHTMLAttributes, ThHTMLAttributes } from 'react';
import { cn } from '@/shared/lib/cn';

/** Tabla densa: cabecera de 12 px, filas de 38 px y borde inferior fino. */
export function Table({ className, ...props }: HTMLAttributes<HTMLTableElement>) {
  return (
    <table
      data-slot="table"
      className={cn('w-full border-collapse text-sm', className)}
      {...props}
    />
  );
}

export function Th({ className, ...props }: ThHTMLAttributes<HTMLTableCellElement>) {
  return (
    <th
      scope="col"
      className={cn(
        'h-9 border-b border-border px-3 text-left text-xs font-medium whitespace-nowrap text-muted-foreground first:pl-5 last:pr-5',
        className,
      )}
      {...props}
    />
  );
}

export function Td({ className, ...props }: TdHTMLAttributes<HTMLTableCellElement>) {
  return (
    <td
      className={cn(
        'h-[38px] border-b border-border px-3 py-1.5 align-middle first:pl-5 last:pr-5',
        className,
      )}
      {...props}
    />
  );
}

export type SortDirection = 'asc' | 'desc' | false;

/** Cabecera ordenable: un botón dentro del `th`, con `aria-sort` en la celda. */
export function SortButton({
  direction,
  onClick,
  align = 'left',
  children,
}: {
  direction: SortDirection;
  onClick: () => void;
  align?: 'left' | 'right';
  children: ReactNode;
}) {
  const Icon = direction === 'asc' ? ArrowUp : direction === 'desc' ? ArrowDown : ChevronsUpDown;
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        '-mx-1 inline-flex h-7 items-center gap-1 rounded-md px-1 hover:bg-muted hover:text-ink',
        align === 'right' && 'flex-row-reverse',
      )}
    >
      {children}
      <Icon aria-hidden className="size-3.5" />
    </button>
  );
}

export const ariaSort = (direction: SortDirection) =>
  direction === 'asc' ? 'ascending' : direction === 'desc' ? 'descending' : 'none';
