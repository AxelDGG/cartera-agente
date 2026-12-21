'use client';

import { Download, LoaderCircle, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { formatDate } from '@/shared/lib/format';
import { chartFileName, saveChartAsPng } from '@/shared/lib/save-chart';
import { SaveMark } from '@/shared/ui/animated-icons';
import { Skeleton } from '@/shared/ui/skeleton';
import type { ChartBlock, ChartTools } from '../types';

export const CHART_HEIGHT = 260;

const NOTICE_MS = 2600;

/** `2026-12-21` en la zona horaria de quien mira la página, si el servidor no mandó la fecha. */
function localToday(): string {
  const now = new Date();
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

const TOOL =
  'inline-flex h-9 items-center gap-1.5 rounded-lg px-2 text-xs font-medium text-subtle transition-colors duration-150 hover:bg-muted hover:text-ink disabled:opacity-60';

/**
 * Marco de toda gráfica: título, descripción accesible, alto fijo (sin saltos de layout) y sus
 * acciones: guardarla en la colección, descargarla como imagen o quitarla.
 */
export function ChartFrame({
  block,
  charts,
  legend,
  children,
}: {
  block: ChartBlock;
  charts?: ChartTools | undefined;
  legend?: ReactNode;
  children: ReactNode;
}) {
  const frameRef = useRef<HTMLElement>(null);
  const chartRef = useRef<HTMLDivElement>(null);
  const timerRef = useRef<number | undefined>(undefined);
  const [downloading, setDownloading] = useState(false);
  const [notice, setNotice] = useState('');

  useEffect(() => () => window.clearTimeout(timerRef.current), []);

  /** Aviso breve, también para lectores de pantalla: una sola región viva fuera de los botones. */
  function announce(message: string) {
    window.clearTimeout(timerRef.current);
    setNotice(message);
    timerRef.current = window.setTimeout(() => setNotice(''), NOTICE_MS);
  }

  const { title } = block;
  const saved = charts?.isSaved(block) ?? false;

  function toggleSaved() {
    if (!charts?.toggleSaved || !frameRef.current) return;
    const result = charts.toggleSaved(block, frameRef.current);
    announce(
      result === 'saved'
        ? 'Gráfica guardada.'
        : result === 'removed'
          ? 'Se quitó de tus guardadas.'
          : 'Tus guardadas están llenas: quita una para guardar otra.',
    );
  }

  async function download() {
    if (!chartRef.current || downloading) return;
    setDownloading(true);
    const date = charts?.asOf ?? localToday();
    try {
      await saveChartAsPng(chartRef.current, {
        title,
        footnote: `Cartera · datos al ${formatDate(date)} · datos ficticios`,
        fileName: chartFileName(title, date),
      });
      announce('Imagen lista.');
    } catch {
      announce('No se pudo generar la imagen.');
    } finally {
      setDownloading(false);
    }
  }

  const collectible = Boolean(charts?.toggleSaved);

  return (
    <figure ref={frameRef} className="flex flex-col gap-3 rounded-2xl bg-card p-5 shadow-ring">
      <figcaption className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <span className="text-[1.0625rem] font-medium tracking-[-0.02em] text-ink">{title}</span>
        <span className="-my-1.5 -mr-2 ml-auto flex items-center gap-1">
          {legend ? <span className="mr-2">{legend}</span> : null}
          {collectible ? (
            <button
              type="button"
              onClick={toggleSaved}
              aria-pressed={saved}
              aria-label={`Guardar gráfica: ${title}`}
              title={saved ? 'Quitar de tus guardadas' : 'Guardar en tus guardadas'}
              className={`${TOOL} ${saved ? 'text-primary hover:text-primary' : ''}`}
            >
              <SaveMark saved={saved} className="size-4" />
              {saved ? 'Guardada' : 'Guardar'}
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => void download()}
            disabled={downloading}
            aria-label={`Descargar imagen: ${title}`}
            title="Descargar como imagen PNG"
            className={TOOL}
          >
            {downloading ? (
              <LoaderCircle aria-hidden className="size-4 animate-spin" />
            ) : (
              <Download aria-hidden className="size-4" />
            )}
            {collectible ? null : 'Descargar PNG'}
          </button>
          {charts?.remove ? (
            <button
              type="button"
              onClick={() => charts.remove?.(block)}
              aria-label={`Quitar de guardadas: ${title}`}
              className={TOOL}
            >
              <Trash2 aria-hidden className="size-4" />
              Quitar
            </button>
          ) : null}
        </span>
      </figcaption>
      <div ref={chartRef} role="img" aria-label={block.aria_label} style={{ height: CHART_HEIGHT }}>
        {children}
      </div>
      <p role="status" className={notice ? '-mt-1 text-xs text-muted-foreground' : 'sr-only'}>
        {notice}
      </p>
    </figure>
  );
}

export function ChartSkeleton() {
  return <Skeleton className="rounded-2xl" style={{ height: CHART_HEIGHT + 68 }} />;
}

export function LegendItem({ color, label }: { color: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-subtle">
      <span aria-hidden className="size-2.5 rounded-full" style={{ background: color }} />
      {label}
    </span>
  );
}
