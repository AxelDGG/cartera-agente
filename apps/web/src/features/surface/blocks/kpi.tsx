'use client';

import { cn } from '@/shared/lib/cn';
import { formatDays, formatMoney, formatPercent } from '@/shared/lib/format';
import { useCountUp } from '@/shared/lib/use-count-up';
import type { BlockProps } from '../types';

const FORMATTERS = { money: formatMoney, days: formatDays, percent: formatPercent } as const;

export function KpiBlock({ block, entrance }: BlockProps<'kpi'>) {
  const shown = useCountUp(block.value, entrance === 'build', 900, 150);
  return (
    <div className="flex h-24 flex-col justify-center gap-0.5 rounded-2xl bg-card px-5 shadow-ring">
      <p className="truncate text-[0.8125rem] text-muted-foreground">{block.label}</p>
      <p
        className={cn(
          'font-display text-2xl tracking-[-0.02em] tabular-nums md:text-[1.75rem]',
          block.tone === 'danger' ? 'text-overdue-foreground' : 'text-ink',
        )}
      >
        {/* El lector de pantalla recibe el valor final, no la cuenta. */}
        <span aria-hidden>{FORMATTERS[block.format](shown)}</span>
        <span className="sr-only">{FORMATTERS[block.format](block.value)}</span>
      </p>
      {block.detail ? <p className="truncate text-xs text-subtle">{block.detail}</p> : null}
    </div>
  );
}
