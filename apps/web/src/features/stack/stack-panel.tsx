'use client';

import { Dialog } from '@base-ui/react/dialog';
import { Tabs } from '@base-ui/react/tabs';
import { ArrowUpRight, Layers, X } from 'lucide-react';
import { useId, useState } from 'react';
import { StackDiagram } from './stack-diagram';
import { LANES, LAYERS, NODES, PATHS, type PathId, type StackPath } from './stack-data';

/**
 * Los pasos del camino elegido. En pantalla ancha acompañan al diagrama en dos columnas; en
 * una angosta, donde el diagrama no cabría a buen tamaño, son el diagrama: una línea vertical
 * de piezas, cada una con el lugar donde corre. Es también el equivalente en texto del dibujo.
 */
function PathSteps({ path, id }: { path: StackPath; id: string }) {
  const last = path.steps.length - 1;
  return (
    <ol id={id} aria-label={`Paso a paso: ${path.label}`} className="lg:columns-2 lg:gap-10">
      {path.steps.map((step, index) => {
        const node = NODES[step.node];
        return (
          <li
            key={`${step.node}-${index}`}
            className="relative flex break-inside-avoid gap-3 pb-6 last:pb-0 lg:pb-4"
          >
            {/* La línea que une un paso con el siguiente: en teléfono es la flecha del diagrama. */}
            {index < last ? (
              <span
                aria-hidden
                className="absolute top-7 bottom-1 left-[11px] w-px bg-border lg:hidden"
              />
            ) : null}
            <span
              aria-hidden
              className="relative grid size-6 shrink-0 place-items-center rounded-full bg-primary text-[0.6875rem] font-semibold text-primary-foreground tabular-nums"
            >
              {index + 1}
            </span>
            <div className="flex min-w-0 flex-col gap-1 pt-0.5">
              <p className="text-sm leading-snug">
                <span className="font-medium break-words text-ink">{node.title}</span>
                <span className="text-muted-foreground"> · {LANES[node.lane].title}</span>
              </p>
              <p className="text-sm text-subtle">{step.text}</p>
              {step.aside ? (
                <p className="mt-1 rounded-lg border border-dashed border-primary bg-primary-soft px-3 py-2 text-sm text-subtle">
                  <span className="font-medium text-ink">
                    {NODES[step.aside.node].title} · {LANES[NODES[step.aside.node].lane].title}.
                  </span>{' '}
                  {step.aside.text}
                </p>
              ) : null}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

function StackLayers() {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-4">
      <h3 id={headingId} className="font-display text-lg tracking-[-0.01em] text-ink">
        Stack por capa
      </h3>
      <div className="gap-3 sm:columns-2 lg:columns-3">
        {LAYERS.map((layer) => (
          <section
            key={layer.id}
            aria-label={layer.title}
            className="mb-3 break-inside-avoid rounded-xl bg-card p-4 shadow-ring"
          >
            <h4 className="text-sm font-semibold text-ink">{layer.title}</h4>
            <p className="text-xs text-muted-foreground">{layer.where}</p>
            <dl className="mt-3 flex flex-col gap-1.5 text-[0.8125rem]">
              {layer.items.map((item) => (
                <div key={item.name} className="flex items-baseline justify-between gap-3">
                  <dt className="text-ink">{item.name}</dt>
                  <dd className="text-right text-subtle tabular-nums">{item.value}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
    </section>
  );
}

/**
 * Botón de la barra y panel con el diagrama de cómo está hecha la demo. Es una isla aparte: no
 * lee nada de la conversación ni del servidor, todo lo que muestra está en `stack-data.ts`.
 */
export function StackPanel({ repoUrl }: { repoUrl?: string | undefined }) {
  const [active, setActive] = useState<PathId>('pregunta');
  const stepsId = useId();

  return (
    <Dialog.Root>
      <Dialog.Trigger className="inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium text-ink hover:bg-muted">
        <Layers aria-hidden className="size-4" />
        Stack
      </Dialog.Trigger>

      <Dialog.Portal>
        {/* Mismo patrón que Guardadas: entrada y salida con los atributos de transición de
            Base UI, que se queda con el foco, el bloqueo del scroll y Escape. */}
        <Dialog.Backdrop className="fixed inset-0 z-50 bg-[var(--overlay)] transition-opacity duration-300 ease-brand data-[ending-style]:opacity-0 data-[starting-style]:opacity-0" />
        <Dialog.Popup className="fixed inset-y-0 right-0 z-50 flex w-full max-w-5xl flex-col bg-background shadow-ring outline-none transition-transform duration-[420ms] ease-brand data-[ending-style]:translate-x-full data-[ending-style]:duration-300 data-[starting-style]:translate-x-full">
          <div className="flex items-start gap-4 border-b border-border px-5 py-4 sm:px-6 sm:py-5">
            <div className="flex min-w-0 flex-col gap-1">
              <Dialog.Title className="font-display text-xl tracking-[-0.02em] text-ink sm:text-2xl">
                Cómo está hecha
              </Dialog.Title>
              <Dialog.Description className="max-w-2xl text-sm text-subtle">
                Por dónde pasa cada camino y dónde corre cada pieza. Las cifras las pone el
                servidor, nunca el modelo.
              </Dialog.Description>
              {repoUrl ? (
                <a
                  href={repoUrl}
                  className="mt-1 inline-flex w-fit items-center gap-1 rounded-sm text-sm font-medium text-primary hover:underline"
                >
                  Ver el código
                  <ArrowUpRight aria-hidden className="size-4" />
                </a>
              ) : null}
            </div>
            <Dialog.Close
              aria-label="Cerrar stack"
              className="-mt-1 -mr-2 ml-auto grid size-9 shrink-0 place-items-center rounded-lg text-subtle hover:bg-muted hover:text-ink"
            >
              <X aria-hidden className="size-5" />
            </Dialog.Close>
          </div>

          <div className="flex flex-1 flex-col gap-10 overflow-y-auto px-5 py-6 sm:px-6">
            <figure
              aria-label="Diagrama de arquitectura de la demo"
              className="flex flex-col gap-5"
            >
              <Tabs.Root
                value={active}
                onValueChange={(value) => setActive(value as PathId)}
                className="flex flex-col gap-5"
              >
                <Tabs.List
                  aria-label="Camino que se resalta"
                  className="relative z-0 flex w-fit max-w-full rounded-lg bg-muted p-1"
                >
                  {PATHS.map((path) => (
                    <Tabs.Tab
                      key={path.id}
                      value={path.id}
                      className="h-8 rounded-md px-3 text-sm font-medium whitespace-nowrap text-subtle outline-none hover:text-ink focus-visible:outline-2 focus-visible:outline-ring data-active:text-ink"
                    >
                      {path.label}
                    </Tabs.Tab>
                  ))}
                  {/* La pastilla se desliza con CSS; con movimiento reducido, la regla global
                      la deja en su lugar sin recorrido. */}
                  <Tabs.Indicator className="absolute top-(--active-tab-top) left-0 -z-10 h-(--active-tab-height) w-(--active-tab-width) translate-x-(--active-tab-left) rounded-md bg-card shadow-ring transition-[translate,width] duration-300 ease-brand" />
                </Tabs.List>

                <div className="hidden lg:block">
                  <StackDiagram active={active} describedBy={stepsId} />
                </div>

                {PATHS.map((path) => (
                  <Tabs.Panel
                    key={path.id}
                    value={path.id}
                    className="rounded-lg outline-none focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
                  >
                    <PathSteps path={path} id={stepsId} />
                  </Tabs.Panel>
                ))}
              </Tabs.Root>
            </figure>

            <StackLayers />
          </div>

          <p className="border-t border-border px-5 py-3 text-xs text-muted-foreground sm:px-6">
            Las versiones son las de los package.json del repositorio. Datos ficticios.
          </p>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
