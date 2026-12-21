'use client';

import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { useEffect, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { landFlight, useCaptureFlights, type CaptureFlight } from './capture';

/** La ficha se asoma un instante sobre la gráfica antes de salir hacia el botón. */
const TAKE_OFF_S = 0.2;
/** Duración aproximada del viaje, para repartir el desvanecido sobre su tramo final. */
const TRAVEL_S = 0.6;

/*
 * Dos resortes, uno por eje: el vertical es más rápido que el horizontal, así que la ficha
 * primero sube y luego se cierra hacia el botón. El arco sale de la física, sin trazarlo a mano.
 */
const ACROSS = {
  type: 'spring',
  visualDuration: 0.55,
  bounce: 0,
  delay: TAKE_OFF_S,
} as const;
const UP = { type: 'spring', visualDuration: 0.4, bounce: 0.1, delay: TAKE_OFF_S } as const;

function Flight({ flight }: { flight: CaptureFlight }) {
  // El icono y el contador rebotan cuando la ficha termina de desvanecerse dentro del icono, no
  // cuando el resorte acaba de asentarse, que es bastante después y ya no se ve.
  useEffect(() => {
    const timer = window.setTimeout(() => landFlight(flight.id), (TAKE_OFF_S + TRAVEL_S) * 1000);
    return () => window.clearTimeout(timer);
  }, [flight.id]);

  return (
    <m.div
      data-capture-flight=""
      aria-hidden
      className="pointer-events-none fixed z-[60]"
      style={{ left: flight.x, top: flight.y }}
      initial={{ x: 0 }}
      animate={{ x: flight.dx }}
      exit={{ opacity: 0, transition: { duration: 0.12 } }}
      transition={ACROSS}
    >
      <m.div initial={{ y: 0 }} animate={{ y: flight.dy }} transition={UP}>
        {/* Se encoge mientras viaja y se desvanece al entrar en el icono. El origen de la
            escala es la esquina de esta capa, que es justo el centro de la ficha (la ficha va
            centrada sobre ese punto): con el origen por defecto se encogería hacia un lado y
            aterrizaría fuera del botón. */}
        <m.div
          style={{ transformOrigin: '0 0' }}
          initial={{ scale: 1, opacity: 1 }}
          animate={{ scale: 0.3, opacity: [1, 1, 0] }}
          transition={{
            scale: { type: 'spring', visualDuration: 0.5, bounce: 0, delay: TAKE_OFF_S + 0.05 },
            opacity: { duration: TRAVEL_S, times: [0, 0.55, 1], ease: 'easeIn', delay: TAKE_OFF_S },
          }}
        >
          {/* Miniatura de gráfica dibujada a propósito en vez de encoger la tarjeta real: una
              tarjeta reducida a ese tamaño es un manchón de líneas. */}
          <m.div
            className="grid size-14 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-2xl bg-card text-primary shadow-ring"
            initial={{ scale: 0.4, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ type: 'spring', visualDuration: 0.22, bounce: 0.5 }}
          >
            <svg
              viewBox="0 0 24 24"
              width="26"
              height="26"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.6"
              strokeLinecap="round"
            >
              <path d="M6 19v-7M12 19V5M18 19v-4" />
            </svg>
          </m.div>
        </m.div>
      </m.div>
    </m.div>
  );
}

const noSubscription = () => () => {};

/** Fichas en vuelo hacia "Guardadas". Viven en `body` para no quedar recortadas por nadie. */
export function CaptureFlights() {
  const flights = useCaptureFlights();
  const hydrated = useSyncExternalStore(
    noSubscription,
    () => true,
    () => false,
  );
  if (!hydrated) return null;
  return createPortal(
    <AnimatePresence>
      {flights.map((flight) => (
        <Flight key={flight.id} flight={flight} />
      ))}
    </AnimatePresence>,
    document.body,
  );
}
