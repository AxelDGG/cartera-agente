'use client';

import * as m from 'motion/react-m';
import { useId } from 'react';
import { usePrefersReducedMotion } from '@/shared/lib/use-reduced-motion';
import { LANES, NODES, PATHS, type Lane, type NodeId, type PathId } from './stack-data';

/*
 * El dibujo vive en coordenadas fijas (1000 de ancho) y el SVG escala al contenedor: así las
 * cajas, las flechas y el texto se mantienen nítidos y alineados sin medir el DOM. Solo se
 * muestra donde cabe a buen tamaño de letra; en pantallas angostas la lista de pasos hace de
 * diagrama vertical (ver `stack-panel.tsx`).
 */
const WIDTH = 1000;
const HEIGHT = 502;
const NODE_H = 56;
/** Tope de cada fila de cajas; el centro queda 28 más abajo. */
const ROW = [72, 156, 240, 324] as const;

const LANE_BOX: Record<Lane, { x: number; w: number }> = {
  navegador: { x: 0, w: 208 },
  vercel: { x: 232, w: 136 },
  lambda: { x: 392, w: 444 },
  servicios: { x: 860, w: 140 },
};
const LANE_BOTTOM = 396;

const COL = { navegador: 12, vercel: 244, a: 406, b: 638, servicios: 870 } as const;

interface Box {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

const box = (x: number, row: number, w = 184): Box => ({ x, y: ROW[row]!, w, h: NODE_H });

const LAYOUT: Record<NodeId, Box> = {
  pregunta: box(COL.navegador, 0),
  superficie: box(COL.navegador, 1),
  escuchar: box(COL.navegador, 2),
  apruebas: box(COL.navegador, 3),
  // La reescritura atraviesa las cuatro filas: todo lo que va al API pasa por ella.
  reescritura: { x: COL.vercel, y: ROW[0], w: 112, h: ROW[3] + NODE_H - ROW[0] },
  chat: box(COL.a, 0),
  hidratacion: box(COL.a, 1),
  narraciones: box(COL.a, 2),
  recordatorios: box(COL.a, 3),
  agente: box(COL.b, 0),
  herramientas: box(COL.b, 1),
  repositorio: box(COL.b, 2),
  outbox: box(COL.b, 3),
  claude: box(COL.servicios, 0, 120),
  ssm: box(COL.servicios, 1, 120),
  elevenlabs: box(COL.servicios, 2, 120),
};

/**
 * Altura a la que cada camino cruza la reescritura. El número del paso se pinta ahí y no en la
 * esquina de la caja, que es alta y quedaría lejos de la flecha.
 */
const CROSSING: Record<PathId, number> = { pregunta: 100, voz: 270, accion: 352 };

interface Edge {
  readonly d: string;
  readonly paths: readonly PathId[];
  /** Ida y vuelta entre las dos piezas (la consulta al modelo). */
  readonly twoWay?: boolean;
  /** Línea punteada: no es parte de una petición, o es una llamada a un servicio externo. */
  readonly dashed?: boolean;
}

// En el orden en que se recorren: así la flecha que se dibuja primero es la del primer paso.
const EDGES: readonly Edge[] = [
  { d: 'M196 100 H244', paths: ['pregunta'] },
  { d: 'M356 100 H406', paths: ['pregunta'] },
  { d: 'M590 100 H638', paths: ['pregunta'] },
  { d: 'M822 100 H870', paths: ['pregunta'], twoWay: true, dashed: true },
  { d: 'M730 128 V156', paths: ['pregunta'] },
  { d: 'M196 260 H244', paths: ['voz'] },
  { d: 'M356 260 H406', paths: ['voz'] },
  { d: 'M590 256 H614 V204 H638', paths: ['voz'] },
  // La voz de proveedor: sale por debajo de las narraciones y rodea el repositorio.
  { d: 'M498 296 V310 H846 V268 H870', paths: ['voz'], twoWay: true, dashed: true },
  { d: 'M730 212 V240', paths: ['pregunta', 'voz'] },
  { d: 'M638 184 H590', paths: ['pregunta'] },
  { d: 'M406 184 H196', paths: ['pregunta'] },
  { d: 'M406 280 H196', paths: ['voz'] },
  { d: 'M196 352 H244', paths: ['accion'] },
  { d: 'M356 352 H406', paths: ['accion'] },
  { d: 'M590 340 H614 V284 H638', paths: ['accion'] },
  { d: 'M590 364 H638', paths: ['accion'] },
  // La llave se lee de SSM una vez, al arrancar la función; no es parte de ningún camino.
  { d: 'M870 184 H846 V120 H822', paths: [], dashed: true },
];

/** Números de paso de cada pieza en el camino elegido (una pieza puede repetirse). */
function stepNumbers(active: PathId): Map<NodeId, number[]> {
  const path = PATHS.find((item) => item.id === active)!;
  const numbers = new Map<NodeId, number[]>();
  path.steps.forEach((step, index) => {
    numbers.set(step.node, [...(numbers.get(step.node) ?? []), index + 1]);
  });
  return numbers;
}

function involved(active: PathId): Set<NodeId> {
  const path = PATHS.find((item) => item.id === active)!;
  return new Set(
    path.steps.flatMap((step) => (step.aside ? [step.node, step.aside.node] : [step.node])),
  );
}

const badgeWidth = (label: string) => (label.length > 2 ? 14 + label.length * 6 : 22);

/** Número del paso. `x` es el borde izquierdo: en la esquina de una caja no debe salirse. */
function StepBadge({ x, cy, label }: { x: number; cy: number; label: string }) {
  const w = badgeWidth(label);
  const cx = x + w / 2;
  return (
    <m.g
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.2, delay: 0.1 }}
    >
      <rect x={x} y={cy - 11} width={w} height={22} rx={11} className="fill-primary" />
      <text
        x={cx}
        y={cy + 4}
        textAnchor="middle"
        className="fill-primary-foreground text-[11px] font-semibold tabular-nums"
      >
        {label}
      </text>
    </m.g>
  );
}

function NodeBox({ id, active }: { id: NodeId; active: boolean }) {
  const { x, y, w, h } = LAYOUT[id];
  const node = NODES[id];
  const tall = id === 'reescritura';
  // En la reescritura el texto va entre los cruces de la voz y de la hidratación (filas 2 y 3).
  const titleY = tall ? 214 : y + 24;
  const cx = x + w / 2;
  return (
    <g>
      <rect
        x={x}
        y={y}
        width={w}
        height={h}
        rx={10}
        className={`transition-colors duration-300 ${active ? 'fill-primary-soft stroke-primary' : 'fill-card stroke-border'}`}
        strokeWidth={active ? 1.5 : 1}
      />
      <text
        x={tall ? cx : x + 12}
        y={titleY}
        textAnchor={tall ? 'middle' : 'start'}
        className="fill-ink text-[12.5px] font-semibold"
      >
        {node.title}
      </text>
      {tall ? (
        <>
          <text x={cx} y={titleY + 16} textAnchor="middle" className="fill-subtle text-[11px]">
            /api/* hacia
          </text>
          <text x={cx} y={titleY + 30} textAnchor="middle" className="fill-subtle text-[11px]">
            el API
          </text>
        </>
      ) : (
        <text x={x + 12} y={y + 41} className="fill-subtle text-[11px]">
          {node.detail}
        </text>
      )}
    </g>
  );
}

/** Diagrama de arquitectura con el camino elegido resaltado. Solo para pantallas anchas. */
export function StackDiagram({ active, describedBy }: { active: PathId; describedBy: string }) {
  const reduced = usePrefersReducedMotion();
  const ids = useId();
  const arrowMuted = `${ids}-flecha`;
  const arrowActive = `${ids}-flecha-activa`;
  const path = PATHS.find((item) => item.id === active)!;
  const numbers = stepNumbers(active);
  const inPath = involved(active);
  const activeEdges = EDGES.filter((edge) => edge.paths.includes(active));

  return (
    <svg
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      role="img"
      aria-label={`Diagrama del camino «${path.label}». ${path.summary} Los pasos numerados siguen en la lista.`}
      aria-describedby={describedBy}
      className="h-auto w-full font-sans select-none"
    >
      <defs>
        {[
          { id: arrowMuted, className: 'fill-muted-foreground' },
          { id: arrowActive, className: 'fill-primary' },
        ].map((marker) => (
          <marker
            key={marker.id}
            id={marker.id}
            viewBox="0 0 10 10"
            refX={10}
            refY={5}
            markerWidth={7}
            markerHeight={7}
            orient="auto-start-reverse"
          >
            <path d="M0 0 L10 5 L0 10 z" className={marker.className} />
          </marker>
        ))}
      </defs>

      {(Object.keys(LANE_BOX) as Lane[]).map((lane) => {
        const { x, w } = LANE_BOX[lane];
        return (
          <g key={lane}>
            <rect
              x={x + 0.5}
              y={0.5}
              width={w - 1}
              height={LANE_BOTTOM}
              rx={14}
              className="fill-row-hover stroke-border"
            />
            <text x={x + 12} y={24} className="fill-ink text-[13px] font-semibold">
              {LANES[lane].title}
            </text>
            <text x={x + 12} y={42} className="fill-subtle text-[11px]">
              {LANES[lane].detail}
            </text>
          </g>
        );
      })}

      {/* Todas las conexiones en gris, debajo; las del camino elegido se dibujan encima. */}
      {EDGES.map((edge) => (
        <path
          key={edge.d}
          d={edge.d}
          fill="none"
          strokeWidth={1.25}
          strokeDasharray={edge.dashed ? '4 4' : undefined}
          markerEnd={`url(#${arrowMuted})`}
          markerStart={edge.twoWay ? `url(#${arrowMuted})` : undefined}
          className="stroke-muted-foreground/50"
        />
      ))}
      {activeEdges.map((edge, index) => (
        <m.path
          key={`${active}-${edge.d}`}
          d={edge.d}
          fill="none"
          strokeWidth={2}
          strokeDasharray={edge.dashed ? '5 4' : undefined}
          markerEnd={`url(#${arrowActive})`}
          markerStart={edge.twoWay ? `url(#${arrowActive})` : undefined}
          className="stroke-primary"
          // Se dibuja en el orden del recorrido. La punteada aparece sin trazarse: la animación
          // de largo usa el mismo patrón de guiones y lo borraría.
          initial={reduced ? false : edge.dashed ? { opacity: 0 } : { pathLength: 0 }}
          animate={edge.dashed ? { opacity: 1 } : { pathLength: 1 }}
          transition={{ duration: 0.28, delay: index * 0.07, ease: 'easeOut' }}
        />
      ))}

      {(Object.keys(LAYOUT) as NodeId[]).map((id) => (
        <NodeBox key={id} id={id} active={inPath.has(id)} />
      ))}

      {[...numbers].map(([id, list]) => {
        const { x, y, w } = LAYOUT[id];
        const label = list.join(' · ');
        const crossing = id === 'reescritura';
        return (
          <StepBadge
            key={`${active}-${id}`}
            x={crossing ? x + (w - badgeWidth(label)) / 2 : x - 6}
            cy={crossing ? CROSSING[active] : y + 2}
            label={label}
          />
        );
      })}

      <rect x={0.5} y={412.5} width={835} height={36} rx={10} className="fill-card stroke-border" />
      <text x={14} y={435} className="fill-ink text-[12px]">
        <tspan className="font-semibold">Contratos Zod compartidos</tspan>
        <tspan className="fill-subtle">
          {' '}
          · packages/contracts: el cliente y el API validan con los mismos esquemas.
        </tspan>
      </text>
      <rect x={0.5} y={458.5} width={999} height={36} rx={10} className="fill-card stroke-border" />
      <text x={14} y={481} className="fill-ink text-[12px]">
        <tspan className="font-semibold">GitHub Actions</tspan>
        <tspan className="fill-subtle">
          {' '}
          · lint, tokens, tipos, pruebas y build; luego Playwright contra el build, con el guion y
          sin llave.
        </tspan>
      </text>
    </svg>
  );
}
