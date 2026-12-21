'use client';

import { useEffect, useState } from 'react';

const easeOutCubic = (t: number) => 1 - (1 - t) ** 3;

/**
 * Lleva una cifra de cero a su valor al montarse. El valor final es siempre el que mandó el
 * servidor: la animación solo decide cómo se llega a él. Con movimiento reducido no anima.
 */
export function useCountUp(value: number, enabled: boolean, durationMs = 900, delayMs = 0): number {
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    if (!enabled) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const start = performance.now() + delayMs;
    let frame = requestAnimationFrame(function tick(now) {
      const next = reduced ? 1 : Math.min(1, Math.max(0, (now - start) / durationMs));
      setProgress(next);
      if (next < 1) frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [enabled, durationMs, delayMs]);

  return enabled ? value * easeOutCubic(progress) : value;
}
