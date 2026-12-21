import type { z } from 'zod';
import type {
  Aging,
  CollectionsTrend,
  Customer,
  DataKind,
  DebtorRanking,
  InvoiceList,
  PortfolioSummary,
  ReminderDraft,
} from '@cartera/contracts';
import type { RequestContext } from '../context.js';
import type { PortfolioRepository } from '../data/portfolio-repository.js';

/** Resultado que puede ligarse a un bloque de la superficie, etiquetado con su tipo. */
export interface TurnDataMap {
  portfolio_summary: PortfolioSummary;
  debtor_ranking: DebtorRanking;
  invoice_list: InvoiceList;
  aging: Aging;
  collections_trend: CollectionsTrend;
  reminder_draft: ReminderDraft;
}

export type TurnData = { [Kind in DataKind]: { kind: Kind; data: TurnDataMap[Kind] } }[DataKind];

/** Resultado de consulta que el planificador usa pero no se pinta (por ejemplo, buscar un cliente). */
export interface LookupData {
  kind: 'customer_matches';
  data: Customer[];
}

export type ToolResult = TurnData | LookupData;

export interface ToolDeps {
  readonly ctx: RequestContext;
  readonly repo: PortfolioRepository;
}

/** Fallo esperado de una herramienta. El mensaje es para el planificador, en español. */
export class ToolError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ToolError';
  }
}

/**
 * Una herramienta del agente. El registro es la única fuente: de aquí salen las herramientas
 * del modelo, las del guion y las del servidor MCP.
 *
 * - `read` consulta. `prepare` arma un borrador. Ninguna tiene efecto: no existe `write`.
 * - `summarize` es lo que ve el modelo; el resultado completo se queda en el servidor.
 */
export interface ToolDefinition<Schema extends z.ZodType = z.ZodType> {
  readonly name: string;
  readonly kind: 'read' | 'prepare';
  readonly description: string;
  readonly statusLabel: string;
  readonly inputSchema: Schema;
  execute(deps: ToolDeps, input: z.output<Schema>): Promise<ToolResult>;
  summarize(result: ToolResult): unknown;
}

export function defineTool<Schema extends z.ZodType>(
  tool: ToolDefinition<Schema>,
): ToolDefinition<Schema> {
  return tool;
}
