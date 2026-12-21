import { KpiStrip } from '@/features/portfolio/kpi-strip';
import { SavedPanel } from '@/features/saved/saved-panel';
import { StackPanel } from '@/features/stack/stack-panel';
import { ModePill } from '@/features/system/mode-pill';
import { Workspace } from './workspace';

const REPO_URL = process.env.NEXT_PUBLIC_REPO_URL;

// Barra, encabezado y pie se sirven como HTML; las islas de cliente son <Workspace />, los
// botones de stack y de guardadas y los indicadores en vivo.
export default function Home() {
  return (
    <>
      <a
        href="#contenido"
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-card focus:px-3 focus:py-2"
      >
        Saltar al contenido
      </a>

      <header className="sticky top-0 z-40 h-11 bg-nav backdrop-blur-xl">
        <div className="mx-auto flex h-full max-w-page items-center gap-3 px-6">
          <span className="font-display text-lg font-medium tracking-tight text-ink">Cartera</span>
          <span className="rounded-full bg-primary-soft px-2 py-0.5 text-xs font-medium text-primary">
            Demo
          </span>
          {/* En teléfono la barra prioriza la marca, el aviso de demo y las acciones. */}
          <span className="hidden sm:contents">
            <ModePill />
          </span>
          {/* El enlace al repositorio vive dentro del panel de stack, junto al diagrama: ahí se
              entiende qué se va a ver, y la barra de teléfono queda con dos botones. */}
          <div className="ml-auto flex items-center gap-1">
            <StackPanel repoUrl={REPO_URL} />
            <SavedPanel />
          </div>
        </div>
      </header>

      <main id="contenido" className="flex-1">
        <section className="bg-hero">
          <div className="mx-auto flex max-w-page flex-col gap-4 px-6 pt-16 pb-10 md:pt-24">
            <h1 className="text-[2.75rem] leading-[1.02] tracking-[-0.03em] md:text-[3.5rem]">
              Pregúntale a tu cartera.
            </h1>
            <p className="max-w-xl text-[1.0625rem] text-subtle">
              Escribe o dicta la pregunta. La respuesta llega armada: indicadores, tablas y gráficas
              con tus cifras. Tú apruebas cada acción.
            </p>
          </div>
        </section>

        <div className="mx-auto flex max-w-page flex-col gap-8 px-6 pt-8 pb-24">
          <KpiStrip />
          <Workspace />
        </div>
      </main>

      <footer className="border-t border-border">
        <p className="mx-auto max-w-page px-6 py-6 text-sm text-muted-foreground">
          Demo independiente hecha por Axel De Gyves para el equipo de Savio. Datos ficticios. No es
          un producto de Savio.
        </p>
      </footer>
    </>
  );
}
