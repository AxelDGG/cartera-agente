'use client';

import dynamic from 'next/dynamic';
import { Component, type ComponentType, type ReactNode } from 'react';
import { CATALOG_VERSION, type Block, type BlockType, type Surface } from '@cartera/contracts';
import { ChartSkeleton } from './blocks/chart-frame';
import { DebtorTableBlock } from './blocks/debtor-table';
import { InvoiceTableBlock } from './blocks/invoice-table';
import { KpiBlock } from './blocks/kpi';
import { ReminderDraftBlock } from './blocks/reminder-draft';
import { CalloutBlock, TextBlock } from './blocks/text';
import type { BlockProps, OnAction } from './types';

// Las gráficas pesan y no aportan al primer render: se cargan aparte, reservando su alto.
// (next/dynamic exige las opciones como objeto literal en cada llamada).
const BarChartBlock = dynamic(
  () => import('./blocks/charts').then((module) => module.BarChartBlock),
  { ssr: false, loading: () => <ChartSkeleton /> },
);
const LineChartBlock = dynamic(
  () => import('./blocks/charts').then((module) => module.LineChartBlock),
  { ssr: false, loading: () => <ChartSkeleton /> },
);
const AgingChartBlock = dynamic(
  () => import('./blocks/charts').then((module) => module.AgingChartBlock),
  { ssr: false, loading: () => <ChartSkeleton /> },
);

/**
 * Registro del catálogo. `satisfies` hace que la paridad sea un error de compilación: si
 * `contracts` agrega un bloque y aquí falta su componente, el cliente no compila.
 */
const BLOCKS = {
  kpi: KpiBlock,
  bar_chart: BarChartBlock,
  line_chart: LineChartBlock,
  aging_chart: AgingChartBlock,
  invoice_table: InvoiceTableBlock,
  debtor_table: DebtorTableBlock,
  reminder_draft: ReminderDraftBlock,
  text: TextBlock,
  callout: CalloutBlock,
} satisfies { [Type in BlockType]: ComponentType<BlockProps<Type>> };

const CHARTS: ReadonlySet<BlockType> = new Set(['bar_chart', 'line_chart', 'aging_chart']);

/** Un bloque que falla al pintarse no tumba el resto de la respuesta. */
class BlockBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override render() {
    if (this.state.failed) {
      return (
        <p className="rounded-xl bg-muted px-4 py-3 text-sm text-subtle">
          No pudimos mostrar esta parte de la respuesta.
        </p>
      );
    }
    return this.props.children;
  }
}

type Group = { layout: 'kpis' | 'charts' | 'full'; blocks: Block[] };

/**
 * La disposición la decide el cliente con reglas fijas, no el modelo: indicadores seguidos en
 * rejilla, gráficas seguidas lado a lado desde 768 px y lo demás a todo el ancho.
 */
function groupBlocks(blocks: readonly Block[]): Group[] {
  const groups: Group[] = [];
  for (const block of blocks) {
    const layout = block.type === 'kpi' ? 'kpis' : CHARTS.has(block.type) ? 'charts' : 'full';
    const last = groups.at(-1);
    if (last && layout !== 'full' && last.layout === layout) last.blocks.push(block);
    else groups.push({ layout, blocks: [block] });
  }
  return groups;
}

const KPI_COLUMNS: Record<number, string> = {
  1: 'grid-cols-1',
  2: 'grid-cols-2',
  3: 'grid-cols-1 sm:grid-cols-3',
};

export interface SurfaceViewProps {
  readonly surface: Surface;
  readonly onAction: OnAction;
  readonly sentReminders: ReadonlySet<string>;
  /** Mientras hay un turno en curso, las acciones de respuestas anteriores se desactivan. */
  readonly disabled?: boolean;
}

/** Pinta una superficie ya validada e hidratada por el servidor. */
export function SurfaceView({
  surface,
  onAction,
  sentReminders,
  disabled = false,
}: SurfaceViewProps) {
  if (surface.catalog_version !== CATALOG_VERSION) {
    return (
      <section aria-label={surface.title} className="flex flex-col gap-2">
        <h2 className="text-[1.5rem] md:text-[1.875rem]">{surface.title}</h2>
        <p className="text-sm text-muted-foreground">
          Esta respuesta se armó con una versión anterior. Vuelve a preguntar para verla completa.
        </p>
      </section>
    );
  }

  const render = (block: Block, key: number) => {
    const BlockComponent = BLOCKS[block.type] as ComponentType<BlockProps<BlockType>>;
    return (
      <BlockBoundary key={key}>
        <BlockComponent
          block={block}
          onAction={onAction}
          sentReminders={sentReminders}
          disabled={disabled}
        />
      </BlockBoundary>
    );
  };

  return (
    <section aria-label={surface.title} className="reveal flex flex-col gap-4">
      <h2 className="text-[1.5rem] md:text-[1.875rem]">{surface.title}</h2>
      {groupBlocks(surface.blocks).map((group, index) => {
        if (group.layout === 'kpis') {
          return (
            <div
              key={index}
              className={`grid gap-3 ${KPI_COLUMNS[group.blocks.length] ?? 'grid-cols-2 md:grid-cols-4'}`}
            >
              {group.blocks.map(render)}
            </div>
          );
        }
        if (group.layout === 'charts' && group.blocks.length > 1) {
          return (
            <div key={index} className="grid gap-4 md:grid-cols-2">
              {group.blocks.map(render)}
            </div>
          );
        }
        return group.blocks.map((block, inner) => render(block, index * 100 + inner));
      })}
    </section>
  );
}
