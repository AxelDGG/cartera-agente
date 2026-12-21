import { Info, TriangleAlert } from 'lucide-react';
import type { BlockProps } from '../types';

export function TextBlock({ block }: BlockProps<'text'>) {
  return <p className="max-w-2xl text-[1.0625rem] text-foreground">{block.text}</p>;
}

export function CalloutBlock({ block }: BlockProps<'callout'>) {
  const warning = block.tone === 'warning';
  const Icon = warning ? TriangleAlert : Info;
  return (
    <p
      className={
        warning
          ? 'flex gap-2.5 rounded-xl bg-partial px-4 py-3 text-sm text-partial-foreground'
          : 'flex gap-2.5 rounded-xl bg-primary-soft px-4 py-3 text-sm text-ink'
      }
    >
      <Icon aria-hidden className="mt-0.5 size-4 shrink-0" />
      {block.text}
    </p>
  );
}
