'use client';

import { Dialog } from '@base-ui/react/dialog';
import { Bookmark, X } from 'lucide-react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { ChartBlockView } from '@/features/surface/surface-view';
import { formatDate } from '@/shared/lib/format';
import { SPRING } from '@/shared/ui/motion-provider';
import {
  SAVED_ICON_ATTRIBUTE,
  SAVED_TARGET_ATTRIBUTE,
  useCaptureArrivals,
  useCaptureFlights,
} from './capture';
import { CaptureFlights } from './capture-flights';
import { MAX_SAVED_CHARTS, savedCharts, useSavedCharts, type SavedChart } from './saved-charts';

/** Día local de un instante ISO, para decir cuándo se guardó. */
function localDay(instant: string): string {
  const date = new Date(instant);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/**
 * Al quitarla, la tarjeta se desvanece y cierra su alto: las de abajo suben con ella en vez de
 * brincar. El espacio entre tarjetas va dentro de cada una (`pb-6`) para que también se cierre,
 * y el `p-1` con margen negativo deja sitio a la sombra que el recorte se comería.
 */
function SavedCard({ item }: { item: SavedChart }) {
  return (
    <m.li
      className="-m-1 overflow-hidden p-1"
      exit={{
        opacity: 0,
        height: 0,
        transition: { ...SPRING.settle, opacity: { duration: 0.15 } },
      }}
    >
      <div className="flex flex-col gap-2 pb-6">
        <ChartBlockView
          block={item.block}
          charts={{
            asOf: item.as_of,
            isSaved: () => true,
            remove: () => savedCharts.remove(item.id),
          }}
        />
        <p className="px-1 text-xs text-muted-foreground">
          {item.question ? <span className="text-subtle">«{item.question}» · </span> : null}
          Guardada el {formatDate(localDay(item.saved_at))}
          {item.as_of ? ` · datos al ${formatDate(item.as_of)}` : ''}
        </p>
      </div>
    </m.li>
  );
}

/**
 * Botón de la barra superior y panel con las gráficas guardadas. Es una isla de cliente aparte
 * de la conversación: comparte con ella solo el almacén del navegador.
 */
export function SavedPanel() {
  const saved = useSavedCharts();
  const count = saved.length;
  const marker = { [SAVED_TARGET_ATTRIBUTE]: '' };
  const iconMarker = { [SAVED_ICON_ATTRIBUTE]: '' };
  // Cada ficha que aterriza vuelve a montar el icono y el contador, que entran grandes y se
  // asientan con un resorte.
  const arrivals = useCaptureArrivals();
  // El número a la vista espera a la ficha: mientras una gráfica va en vuelo todavía no cuenta,
  // y sube justo cuando llega y el contador rebota. El nombre accesible del botón sí cambia al
  // instante, igual que el aviso de "Gráfica guardada": quien no ve la animación no espera nada.
  // Con movimiento reducido no hay vuelo, así que el número también cambia al instante.
  const inFlight = useCaptureFlights().length;
  const shown = Math.max(0, count - inFlight);

  return (
    <Dialog.Root>
      <Dialog.Trigger
        {...marker}
        aria-label={`Guardadas: ${count === 1 ? '1 gráfica' : `${count} gráficas`}`}
        className="inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium text-ink hover:bg-muted"
      >
        <m.span
          key={`icono-${arrivals}`}
          {...iconMarker}
          aria-hidden
          className="inline-grid"
          initial={arrivals > 0 ? { scale: 1.35 } : false}
          animate={{ scale: 1 }}
          transition={{ type: 'spring', stiffness: 520, damping: 13 }}
        >
          <Bookmark className="size-4" />
        </m.span>
        {/* En teléfono la barra no da para el texto: quedan el icono y el contador. */}
        <span className="hidden sm:inline">Guardadas</span>
        {/* Ancho reservado: en el servidor el contador vale 0 y cambia al hidratar. */}
        <m.span
          key={arrivals}
          aria-hidden
          initial={arrivals > 0 ? { scale: 1.5 } : false}
          animate={{ scale: 1 }}
          transition={{ type: 'spring', stiffness: 520, damping: 13 }}
          className={`grid h-5 min-w-5 place-items-center rounded-full px-1 text-[0.6875rem] tabular-nums ${shown > 0 ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground'}`}
        >
          {shown}
        </m.span>
      </Dialog.Trigger>
      <CaptureFlights />

      <Dialog.Portal>
        {/* Entrada y salida con los atributos de transición de Base UI y no con Motion: Base UI
            mantiene montado el panel hasta que termina su transición en CSS, y así el foco, el
            bloqueo del scroll y el cierre con Escape siguen siendo suyos sin coordinar nada. La
            regla global de movimiento reducido acorta estas transiciones a casi cero. */}
        <Dialog.Backdrop className="fixed inset-0 z-50 bg-[var(--overlay)] transition-opacity duration-300 ease-brand data-[ending-style]:opacity-0 data-[starting-style]:opacity-0" />
        <Dialog.Popup className="fixed inset-y-0 right-0 z-50 flex w-full max-w-xl flex-col bg-background shadow-ring outline-none transition-transform duration-[420ms] ease-brand data-[ending-style]:translate-x-full data-[ending-style]:duration-300 data-[starting-style]:translate-x-full">
          <div className="flex items-start gap-4 border-b border-border px-6 py-5">
            <div className="flex flex-col gap-1">
              <Dialog.Title className="font-display text-2xl tracking-[-0.02em] text-ink">
                Guardadas
              </Dialog.Title>
              <Dialog.Description className="text-sm text-subtle">
                {count === 0
                  ? 'Las gráficas que guardes quedan aquí para consultarlas cuando quieras.'
                  : `${count === 1 ? '1 gráfica' : `${count} gráficas`} de ${MAX_SAVED_CHARTS}. Cada una conserva los datos del día en que la guardaste.`}
              </Dialog.Description>
            </div>
            <Dialog.Close
              aria-label="Cerrar guardadas"
              className="-mt-1 -mr-2 ml-auto grid size-9 shrink-0 place-items-center rounded-lg text-subtle hover:bg-muted hover:text-ink"
            >
              <X aria-hidden className="size-5" />
            </Dialog.Close>
          </div>

          <div className="flex-1 overflow-y-auto px-6 py-5">
            {/* La lista se queda montada aunque se vacíe: así la última tarjeta también sale
                animada, y el aviso de vacío aparece cuando ya casi terminó de irse. */}
            <ul className="flex flex-col" aria-hidden={count === 0 || undefined}>
              <AnimatePresence initial={false}>
                {saved.map((item) => (
                  <SavedCard key={item.id} item={item} />
                ))}
              </AnimatePresence>
            </ul>
            <AnimatePresence initial={false}>
              {count === 0 ? (
                <m.div
                  key="empty"
                  className="flex flex-col items-start gap-2 rounded-2xl bg-card p-5 shadow-ring"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1, transition: { delay: 0.2, duration: 0.25 } }}
                >
                  <Bookmark aria-hidden className="size-5 text-muted-foreground" />
                  <p className="text-[0.9375rem] text-ink">Todavía no guardas ninguna gráfica.</p>
                  <p className="text-sm text-subtle">
                    Haz una pregunta y usa «Guardar» en la gráfica que quieras conservar.
                  </p>
                </m.div>
              ) : null}
            </AnimatePresence>
          </div>

          <p className="border-t border-border px-6 py-3 text-xs text-muted-foreground">
            Se guardan solo en este navegador. Datos ficticios.
          </p>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
