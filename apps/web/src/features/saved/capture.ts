import { useSyncExternalStore } from 'react';
import { prefersReducedMotion } from '@/shared/lib/use-reduced-motion';

/** El botón "Guardadas" de la barra superior marca con este atributo a dónde vuela la captura. */
export const SAVED_TARGET_ATTRIBUTE = 'data-saved-target';
/** Y su icono, que es donde la ficha entra y se desvanece. */
export const SAVED_ICON_ATTRIBUTE = 'data-saved-icon';

/** Un vuelo en curso: de dónde sale la ficha (fija a la ventana) y cuánto debe recorrer. */
export interface CaptureFlight {
  readonly id: number;
  readonly x: number;
  readonly y: number;
  readonly dx: number;
  readonly dy: number;
}

/** Si una ficha no avisa que llegó (pestaña oculta, animación cortada), se retira sola. */
const GIVE_UP_MS = 2000;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/*
 * Almacén de módulo y no estado de React: la gráfica que se guarda vive en la conversación y
 * la ficha aterriza en la barra superior, dos islas que no comparten árbol de props.
 */
let flights: readonly CaptureFlight[] = [];
let arrivals = 0;
let nextId = 1;
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** La ficha tocó el botón: sale de la lista y el contador rebota. */
export function landFlight(id: number): void {
  if (!flights.some((flight) => flight.id === id)) return;
  flights = flights.filter((flight) => flight.id !== id);
  arrivals += 1;
  emit();
}

/**
 * Animación de captura. La tarjeta marca con un pulso que se tomó, y una ficha pequeña sale de
 * la gráfica, viaja en arco hasta el icono de "Guardadas" y se desvanece al entrar en él; el
 * icono y el contador acusan recibo con un rebote.
 *
 * El número del contador se pone al día cuando la ficha llega; el aviso para lectores de
 * pantalla y el nombre accesible del botón ya cambiaron cuando esto empieza. Con movimiento
 * reducido no ocurre y todo cambia al instante.
 */
export function captureToSaved(origin: HTMLElement): void {
  const target = document.querySelector<HTMLElement>(`[${SAVED_TARGET_ATTRIBUTE}]`);
  if (!target || prefersReducedMotion()) return;

  // El pulso de la tarjeta se queda en CSS: es un contorno con el color de marca, que en CSS
  // sale directo del token, y no tiene nada que rebotar.
  origin.classList.remove('capture-pulse');
  void origin.offsetWidth; // reinicia la animación si se guarda dos veces seguidas
  origin.classList.add('capture-pulse');
  origin.addEventListener('animationend', () => origin.classList.remove('capture-pulse'), {
    once: true,
  });

  const icon = target.querySelector<HTMLElement>(`[${SAVED_ICON_ATTRIBUTE}]`) ?? target;
  const from = origin.getBoundingClientRect();
  const to = icon.getBoundingClientRect();
  // Sale del centro de la gráfica, o de su parte visible si la tarjeta no cabe en pantalla.
  const x = clamp(from.left + from.width / 2, 32, window.innerWidth - 32);
  const y = clamp(from.top + from.height / 2, 96, window.innerHeight - 48);
  const id = nextId++;
  flights = [
    ...flights,
    { id, x, y, dx: to.left + to.width / 2 - x, dy: to.top + to.height / 2 - y },
  ];
  emit();
  window.setTimeout(() => landFlight(id), GIVE_UP_MS);
}

const NO_FLIGHTS: readonly CaptureFlight[] = [];

export function useCaptureFlights(): readonly CaptureFlight[] {
  return useSyncExternalStore(
    subscribe,
    () => flights,
    () => NO_FLIGHTS,
  );
}

/** Cuántas fichas han llegado: cada valor nuevo es un rebote del contador. */
export function useCaptureArrivals(): number {
  return useSyncExternalStore(
    subscribe,
    () => arrivals,
    () => 0,
  );
}
