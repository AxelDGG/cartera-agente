import type { CSSProperties } from 'react';

/** Retraso de la animación `.enter` de un elemento, para escalonar entradas. */
export function enterDelay(ms: number): CSSProperties {
  return { '--enter-delay': `${ms}ms` } as CSSProperties;
}
