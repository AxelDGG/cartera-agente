'use client';

import { LazyMotion, MotionConfig, type Transition } from 'motion/react';
import type { ReactNode } from 'react';

const loadFeatures = () => import('./motion-features').then((module) => module.default);

/**
 * Resortes de la página. Se fijan por duración visual y no por rigidez: así se comparan a ojo
 * con las entradas en CSS, que duran 0.55 s.
 */
export const SPRING = {
  /** Lo que entra o sale: llega sin rebotar. */
  settle: { type: 'spring', visualDuration: 0.32, bounce: 0 },
  /** Lo que se toca: un rebote corto que se siente físico. */
  pop: { type: 'spring', visualDuration: 0.3, bounce: 0.45 },
} as const satisfies Record<string, Transition>;

/**
 * Motion con el mínimo de JavaScript: los componentes `m` pesan poco y el motor de animación
 * llega aparte, después del primer pintado; todo lo que anima aquí responde a algo que la
 * persona hace, así que nada se pierde por esperarlo. `strict` hace fallar en desarrollo a un
 * `motion.div` que se cuele y arrastre el paquete completo.
 *
 * `reducedMotion="user"` apaga desplazamientos y escalas si la persona pidió menos movimiento;
 * los componentes con ciclos infinitos lo revisan además por su cuenta, porque esa opción deja
 * correr la opacidad.
 */
export function MotionProvider({ children }: { children: ReactNode }) {
  return (
    <LazyMotion features={loadFeatures} strict>
      <MotionConfig reducedMotion="user" transition={SPRING.settle}>
        {children}
      </MotionConfig>
    </LazyMotion>
  );
}
