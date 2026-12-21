import { cn } from '@/shared/lib/cn';
import { formatDays, formatMoney, formatPercent } from '@/shared/lib/format';
import type { BlockProps } from '../types';

const FORMATTERS = { money: formatMoney, days: formatDays, percent: formatPercent } as const;

export function KpiBlock({ block }: BlockProps<'kpi'>) {
  return (
    <div className="flex h-24 flex-col justify-center gap-0.5 rounded-2xl bg-card px-5 shadow-ring">
      <p className="truncate text-[0.8125rem] text-muted-foreground">{block.label}</p>
      <p
        className={cn(
          'font-display text-2xl tracking-[-0.02em] tabular-nums md:text-[1.75rem]',
          block.tone === 'danger' ? 'text-overdue-foreground' : 'text-ink',
        )}
      >
        {FORMATTERS[block.format](block.value)}
      </p>
      {block.detail ? <p className="truncate text-xs text-subtle">{block.detail}</p> : null}
    </div>
  );
}
