'use client';

import { Phone } from 'lucide-react';
import * as m from 'motion/react-m';
import type { SVGProps } from 'react';
import { usePrefersReducedMotion } from '@/shared/lib/use-reduced-motion';
import { SPRING } from './motion-provider';

/*
 * Iconos con movimiento, dibujados sobre los trazos de lucide-react (Mic, AudioLines,
 * BookmarkCheck) para que se vean iguales a los quietos de alrededor. Los ciclos infinitos se
 * apagan con movimiento reducido: la opción global de Motion solo frena desplazamientos y
 * escalas, y un icono que parpadea sin fin también molesta.
 */

const STROKE = {
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
} as const satisfies SVGProps<SVGSVGElement>;

/** Ondas que se abren desde el contorno de su contenedor, que debe estar posicionado. */
export function Ripple({ className = '' }: { className?: string }) {
  const reduced = usePrefersReducedMotion();
  if (reduced) return null;
  return (
    <span aria-hidden className={`pointer-events-none absolute inset-0 ${className}`}>
      {[0, 0.8].map((delay) => (
        <m.span
          key={delay}
          className="absolute inset-0 rounded-full border-2 border-current"
          initial={{ scale: 1, opacity: 0 }}
          animate={{ scale: [1, 1.55], opacity: [0.45, 0] }}
          transition={{ duration: 1.6, ease: 'easeOut', repeat: Infinity, delay }}
        />
      ))}
    </span>
  );
}

/** Micrófono abierto: la cápsula se llena y se vacía como si recibiera la voz. */
export function ListeningMic({ className }: { className?: string }) {
  const reduced = usePrefersReducedMotion();
  return (
    <svg {...STROKE} className={className}>
      <path d="M12 19v3" />
      <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
      <m.rect
        x="9"
        y="2"
        width="6"
        height="13"
        rx="3"
        fill="currentColor"
        initial={{ fillOpacity: 0.35 }}
        animate={reduced ? { fillOpacity: 0.35 } : { fillOpacity: [0.1, 0.55, 0.2, 0.45, 0.1] }}
        transition={{ duration: 1.8, ease: 'easeInOut', repeat: Infinity }}
      />
    </svg>
  );
}

/** Media altura de cada barra de AudioLines y cómo sube y baja mientras suena la voz. */
const BARS: ReadonlyArray<{ x: number; heights: number[]; duration: number }> = [
  { x: 2, heights: [1.5, 3, 1.5], duration: 0.9 },
  { x: 6, heights: [5.5, 2.5, 6.5, 5.5], duration: 1.1 },
  { x: 10, heights: [9, 4, 8, 9], duration: 1.3 },
  { x: 14, heights: [3.5, 7.5, 2.5, 3.5], duration: 1 },
  { x: 18, heights: [6.5, 3, 7, 6.5], duration: 1.2 },
  { x: 22, heights: [1.5, 3, 1.5], duration: 0.8 },
];

/**
 * Barras de sonido mientras habla el agente. Se anima el largo de cada línea y no su escala:
 * así el trazo conserva su grosor y sus puntas redondas.
 */
export function SpeakingBars({ className }: { className?: string }) {
  const reduced = usePrefersReducedMotion();
  return (
    <svg {...STROKE} className={className}>
      {BARS.map(({ x, heights, duration }) => {
        const resting = heights[0] ?? 0;
        return (
          <m.line
            key={x}
            x1={x}
            x2={x}
            initial={{ y1: 12 - resting, y2: 12 + resting }}
            animate={
              reduced
                ? { y1: 12 - resting, y2: 12 + resting }
                : { y1: heights.map((h) => 12 - h), y2: heights.map((h) => 12 + h) }
            }
            transition={{ duration, ease: 'easeInOut', repeat: Infinity }}
          />
        );
      })}
    </svg>
  );
}

/**
 * Marcador de "Guardar". Al pasar a guardado da un salto, se rellena y la palomita se dibuja;
 * al montarse ya guardado (en el panel, al recargar) aparece quieto.
 */
export function SaveMark({ saved, className }: { saved: boolean; className?: string }) {
  const reduced = usePrefersReducedMotion();
  const instant = { duration: 0 };
  return (
    <m.svg
      {...STROKE}
      className={className}
      initial={false}
      animate={{ scale: saved ? [1, 1.3, 1] : 1 }}
      transition={reduced ? instant : { duration: 0.4, ease: [0.2, 1.4, 0.4, 1] }}
    >
      <m.path
        d="M17 3a2 2 0 0 1 2 2v15a1 1 0 0 1-1.496.868l-4.512-2.578a2 2 0 0 0-1.984 0l-4.512 2.578A1 1 0 0 1 5 20V5a2 2 0 0 1 2-2z"
        fill="currentColor"
        initial={false}
        animate={{ fillOpacity: saved ? 0.16 : 0 }}
        transition={reduced ? instant : { duration: 0.2 }}
      />
      <m.path
        d="m9 10 2 2 4-4"
        initial={false}
        animate={{ pathLength: saved ? 1 : 0, opacity: saved ? 1 : 0 }}
        transition={reduced ? instant : { ...SPRING.settle, delay: saved ? 0.08 : 0 }}
      />
    </m.svg>
  );
}

/**
 * Teléfono que timbra cuando empieza la llamada. `ring` cuenta las llamadas: cada valor nuevo
 * vuelve a montar el icono y el timbrazo arranca desde cero; con 0 queda quieto.
 */
export function RingingPhone({ ring, className }: { ring: number; className?: string }) {
  const reduced = usePrefersReducedMotion();
  return (
    <m.span
      key={ring}
      aria-hidden
      className="inline-grid"
      animate={ring > 0 && !reduced ? { rotate: [0, -18, 15, -12, 9, -5, 0] } : undefined}
      transition={{ duration: 0.65, ease: 'easeInOut' }}
    >
      <Phone className={className} />
    </m.span>
  );
}
