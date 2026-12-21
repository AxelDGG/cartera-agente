import { cn } from '@/shared/lib/cn';

const TONES = [
  'bg-[var(--avatar-1)]',
  'bg-[var(--avatar-2)]',
  'bg-[var(--avatar-3)]',
  'bg-[var(--avatar-4)]',
  'bg-[var(--avatar-5)]',
  'bg-[var(--avatar-6)]',
] as const;

/** Las palabras genéricas no aportan a las iniciales de una empresa. */
const SKIP = new Set(['de', 'del', 'la', 'las', 'los', 'el', 'y']);

function initials(name: string): string {
  const words = name.split(/\s+/).filter((word) => !SKIP.has(word.toLowerCase()));
  return (
    words
      .slice(-2)
      .map((word) => word[0])
      .join('') || name.slice(0, 2)
  ).toUpperCase();
}

export function InitialsAvatar({
  id,
  name,
  className,
}: {
  id: number;
  name: string;
  className?: string;
}) {
  return (
    <span
      aria-hidden
      className={cn(
        'grid size-8 shrink-0 place-items-center rounded-full text-xs font-medium text-ink',
        TONES[id % TONES.length],
        className,
      )}
    >
      {initials(name)}
    </span>
  );
}
