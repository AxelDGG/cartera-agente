'use client';

import { useMediaQuery } from './use-media-query';

const QUERY = '(prefers-reduced-motion: reduce)';

/** `true` si la persona pidió menos movimiento en su sistema. */
export function usePrefersReducedMotion(): boolean {
  return useMediaQuery(QUERY);
}

/** Lo mismo fuera de React, para animaciones que se lanzan desde un manejador de evento. */
export function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia(QUERY).matches;
}
