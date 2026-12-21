import type { ReactNode } from 'react';
import { Skeleton } from '@/shared/ui/skeleton';

export const CHART_HEIGHT = 260;

/** Marco de toda gráfica: título, descripción accesible y alto fijo (sin saltos de layout). */
export function ChartFrame({
  title,
  ariaLabel,
  legend,
  children,
}: {
  title: string;
  ariaLabel: string;
  legend?: ReactNode;
  children: ReactNode;
}) {
  return (
    <figure className="flex flex-col gap-3 rounded-2xl bg-card p-5 shadow-ring">
      <figcaption className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <span className="text-[1.0625rem] font-medium tracking-[-0.02em] text-ink">{title}</span>
        {legend}
      </figcaption>
      <div role="img" aria-label={ariaLabel} style={{ height: CHART_HEIGHT }}>
        {children}
      </div>
    </figure>
  );
}

export function ChartSkeleton() {
  return <Skeleton className="rounded-2xl" style={{ height: CHART_HEIGHT + 68 }} />;
}

export function LegendItem({ color, label }: { color: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-subtle">
      <span aria-hidden className="size-2.5 rounded-full" style={{ background: color }} />
      {label}
    </span>
  );
}
