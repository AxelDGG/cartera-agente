/**
 * Lo que cuenta el panel de stack: las piezas de la demo, los tres caminos que las recorren y
 * las versiones por capa. Vive aparte del dibujo para que el diagrama, la lista de pasos y el
 * texto para lectores de pantalla salgan de la misma fuente y no puedan contradecirse.
 *
 * Todo lo que se nombra aquí existe en el repositorio; `stack-data.test.ts` compara las
 * versiones con los `package.json` para que no envejezcan en silencio.
 */

/** Dónde corre cada pieza. */
export type Lane = 'navegador' | 'vercel' | 'lambda' | 'servicios';

export const LANES: Record<Lane, { readonly title: string; readonly detail: string }> = {
  navegador: { title: 'Navegador', detail: 'React 19 · Next.js 16' },
  vercel: { title: 'Vercel', detail: 'sirve la página' },
  lambda: { title: 'API en AWS Lambda', detail: 'Express 5 · Function URL en streaming' },
  servicios: { title: 'Servicios', detail: 'fuera del API' },
};

export type NodeId =
  | 'pregunta'
  | 'superficie'
  | 'escuchar'
  | 'apruebas'
  | 'reescritura'
  | 'chat'
  | 'hidratacion'
  | 'narraciones'
  | 'recordatorios'
  | 'agente'
  | 'herramientas'
  | 'repositorio'
  | 'outbox'
  | 'claude'
  | 'ssm'
  | 'elevenlabs';

export interface StackNode {
  readonly lane: Lane;
  readonly title: string;
  /** Una línea corta: en el diagrama cabe en una caja de unos 170 px. */
  readonly detail: string;
}

export const NODES: Record<NodeId, StackNode> = {
  pregunta: { lane: 'navegador', title: 'Pregunta', detail: 'useChat del AI SDK' },
  superficie: { lane: 'navegador', title: 'Superficie', detail: 'registro de bloques' },
  escuchar: { lane: 'navegador', title: 'Escuchar explicación', detail: 'voz y subtítulos' },
  apruebas: { lane: 'navegador', title: 'Tú apruebas', detail: 'confirmas el envío' },
  reescritura: { lane: 'vercel', title: 'Reescritura', detail: '/api/* hacia el API' },
  chat: { lane: 'lambda', title: 'POST /api/v1/chat', detail: 'Zod y límite de frecuencia' },
  hidratacion: { lane: 'lambda', title: 'Hidratación', detail: 'pone las cifras' },
  narraciones: {
    lane: 'lambda',
    title: 'POST /api/v1/narrations',
    detail: 'plantillas, sin modelo',
  },
  recordatorios: {
    lane: 'lambda',
    title: 'POST /api/v1/reminders',
    detail: 'Idempotency-Key, sin agente',
  },
  agente: { lane: 'lambda', title: 'Agente · runTurn', detail: 'modelo; guion de respaldo' },
  herramientas: {
    lane: 'lambda',
    title: 'Registro de herramientas',
    detail: 'consultan; ninguna escribe',
  },
  repositorio: { lane: 'lambda', title: 'PortfolioRepository', detail: 'memoria y semilla' },
  outbox: { lane: 'lambda', title: 'ReminderOutbox', detail: 'envío simulado y auditoría' },
  claude: { lane: 'servicios', title: 'Claude', detail: 'por el AI SDK' },
  ssm: { lane: 'servicios', title: 'SSM', detail: 'llaves' },
  elevenlabs: { lane: 'servicios', title: 'ElevenLabs', detail: 'voz, opcional' },
};

export type PathId = 'pregunta' | 'accion' | 'voz';

export interface PathStep {
  readonly node: NodeId;
  readonly text: string;
  /** Una pieza que el paso consulta sin que el recorrido pase por ella. */
  readonly aside?: { readonly node: NodeId; readonly text: string };
}

export interface StackPath {
  readonly id: PathId;
  /** Texto de la pestaña. */
  readonly label: string;
  /** Una frase que resume el camino, para el nombre del dibujo. */
  readonly summary: string;
  readonly steps: readonly PathStep[];
}

export const PATHS: readonly StackPath[] = [
  {
    id: 'pregunta',
    label: 'Pregunta',
    summary:
      'Una pregunta va del navegador al agente y vuelve como superficie con cifras del servidor.',
    steps: [
      {
        node: 'pregunta',
        text: 'useChat manda el texto de la pregunta y un historial solo de texto.',
      },
      {
        node: 'reescritura',
        text: 'Next.js reenvía /api/* al API: el navegador ve un solo origen y no hace falta CORS.',
      },
      {
        node: 'chat',
        text: 'Express valida el cuerpo con el contrato Zod y aplica el límite por minuto.',
      },
      {
        node: 'agente',
        text: 'El planificador propone un SurfaceSpec: bloques de un catálogo cerrado, ligados a consultas y sin cifras. Si el modelo falla o pasa de 45 s, responde el guion.',
        aside: {
          node: 'claude',
          text: 'Por el AI SDK, elige bloques y consultas. No escribe cifras: cita marcadores que resuelve el servidor.',
        },
      },
      {
        node: 'herramientas',
        text: 'Las mismas herramientas para el modelo y el guion, con la misma validación de entrada. Consultan o arman un borrador; ninguna tiene efecto.',
      },
      {
        node: 'repositorio',
        text: 'Las consultas leen la cartera: datos en memoria con una semilla determinista.',
      },
      {
        node: 'hidratacion',
        text: 'El servidor valida la propuesta, descarta lo inválido y pone cada cifra desde los datos.',
      },
      {
        node: 'superficie',
        text: 'La superficie llega por SSE y el cliente la pinta con su registro de bloques.',
      },
    ],
  },
  {
    id: 'accion',
    label: 'Acción aprobada',
    summary: 'Una acción con efecto sale del clic de la persona y va por REST, fuera del agente.',
    steps: [
      {
        node: 'apruebas',
        text: 'El agente solo deja un borrador. Enviarlo pide tu clic y una confirmación.',
      },
      {
        node: 'reescritura',
        text: 'La petición pasa por la misma reescritura que el resto del API.',
      },
      {
        node: 'recordatorios',
        text: 'REST, no el agente: llegan solo identificadores y una Idempotency-Key. El modelo no tiene herramientas de escritura.',
      },
      {
        node: 'repositorio',
        text: 'El servidor relee el cliente y las facturas abiertas, y arma el mensaje con la misma función que armó el borrador.',
      },
      {
        node: 'outbox',
        text: 'El envío es simulado y deja una línea de auditoría. Un reintento con la misma llave da el mismo recordatorio.',
      },
    ],
  },
  {
    id: 'voz',
    label: 'Voz',
    summary:
      'La explicación en voz la redacta el servidor sin modelo; la dice una voz de proveedor o el navegador.',
    steps: [
      {
        node: 'escuchar',
        text: 'El cliente manda de cada bloque solo de dónde salió, nunca sus datos.',
      },
      {
        node: 'reescritura',
        text: 'Misma reescritura, mismo origen.',
      },
      {
        node: 'narraciones',
        text: 'El servidor redacta con plantillas, sin modelo y sin costo de tokens.',
        aside: {
          node: 'elevenlabs',
          text: 'Si hay voz de proveedor, recibe cada frase ya redactada, con las cifras en palabras, y devuelve el audio. Nunca recibe texto del navegador.',
        },
      },
      {
        node: 'herramientas',
        text: 'Vuelve a correr las consultas por el mismo registro y la misma validación.',
      },
      {
        node: 'repositorio',
        text: 'Las cifras salen otra vez de los datos, no de lo que mandó el navegador.',
      },
      {
        node: 'escuchar',
        text: 'Suena el audio que mandó el servidor o, sin proveedor, la voz del navegador: oyes la cifra redondeada en palabras y el subtítulo lleva la exacta.',
      },
    ],
  },
];

/** De dónde sale una versión, para que la prueba la compare con el archivo real. */
export type VersionSource =
  | {
      readonly manifest: 'apps/web' | 'apps/api' | 'packages/contracts' | 'e2e';
      readonly dependency: string;
    }
  | { readonly manifest: '.nvmrc' };

export interface StackItem {
  readonly name: string;
  /** La versión, o para lo que no es un paquete, el dato que importa de esa pieza. */
  readonly value: string;
  readonly source?: VersionSource;
}

export interface StackLayer {
  readonly id: 'cliente' | 'api' | 'contratos' | 'infra' | 'pruebas';
  readonly title: string;
  readonly where: string;
  readonly items: readonly StackItem[];
}

const web = (dependency: string) => ({ manifest: 'apps/web', dependency }) as const;
const api = (dependency: string) => ({ manifest: 'apps/api', dependency }) as const;

/**
 * Versiones de los `package.json`, sin el `^`: la mínima fijada, que es la que resuelve el
 * lockfile hoy. Lo que no es un paquete de npm sale de `infra/template.yaml` y de `.nvmrc`.
 */
export const LAYERS: readonly StackLayer[] = [
  {
    id: 'cliente',
    title: 'Cliente',
    where: 'apps/web, en Vercel',
    items: [
      { name: 'Next.js, App Router', value: '16.5.3', source: web('next') },
      { name: 'React', value: '19.3.1', source: web('react') },
      { name: 'Tailwind CSS', value: '4.3.3', source: web('tailwindcss') },
      { name: 'TanStack Query', value: '5.108.9', source: web('@tanstack/react-query') },
      { name: 'TanStack Table', value: '8.21.3', source: web('@tanstack/react-table') },
      { name: 'Recharts', value: '3.11.3', source: web('recharts') },
      { name: 'Base UI', value: '1.10.0', source: web('@base-ui/react') },
      { name: 'Motion', value: '15.0.3', source: web('motion') },
      { name: 'AI SDK, useChat', value: '6.0.351', source: web('ai') },
    ],
  },
  {
    id: 'api',
    title: 'API',
    where: 'apps/api, en AWS Lambda',
    items: [
      { name: 'Node', value: '22', source: { manifest: '.nvmrc' } },
      { name: 'Express', value: '5.3.0', source: api('express') },
      { name: 'AI SDK', value: '6.0.351', source: api('ai') },
      { name: 'Proveedor de Anthropic', value: '3.0.148', source: api('@ai-sdk/anthropic') },
      { name: 'Helmet', value: '9.0.0', source: api('helmet') },
      { name: 'decimal.js', value: '10.6.0', source: api('decimal.js') },
    ],
  },
  {
    id: 'contratos',
    title: 'Contratos',
    where: 'packages/contracts, en los dos lados',
    items: [
      {
        name: 'Zod',
        value: '4.6.7',
        source: { manifest: 'packages/contracts', dependency: 'zod' },
      },
      { name: 'TypeScript', value: '5.9.3', source: api('typescript') },
    ],
  },
  {
    id: 'infra',
    title: 'Infraestructura',
    where: 'infra/template.yaml',
    items: [
      { name: 'Vercel', value: 'cliente' },
      { name: 'AWS Lambda', value: 'Node 22, arm64' },
      { name: 'Lambda Web Adapter', value: 'Express sin cambios' },
      { name: 'Function URL', value: 'en streaming' },
      { name: 'SSM Parameter Store', value: 'llaves del modelo y de la voz' },
      { name: 'ElevenLabs', value: 'voz, opcional' },
      { name: 'AWS SAM', value: 'plantilla' },
    ],
  },
  {
    id: 'pruebas',
    title: 'Pruebas',
    where: 'GitHub Actions, en main y en cada PR',
    items: [
      { name: 'Vitest', value: '5.1.2', source: web('vitest') },
      { name: 'Supertest', value: '7.3.2', source: api('supertest') },
      {
        name: 'Playwright',
        value: '1.66.1',
        source: { manifest: 'e2e', dependency: '@playwright/test' },
      },
    ],
  },
];
