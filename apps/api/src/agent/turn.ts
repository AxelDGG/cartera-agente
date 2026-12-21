import type { PostChatBody, StatusPart, Surface, TurnPart } from '@cartera/contracts';
import type { RequestContext } from '../context.js';

/**
 * Puerto del agente. `http/` no sabe cómo se decide un turno (modelo o guion) y `agent/` no
 * sabe de SSE: solo emite eventos tipados.
 */
export type TurnEvent =
  | { type: 'status'; status: StatusPart }
  | { type: 'surface'; surface: Surface }
  | { type: 'done'; turn: TurnPart };

export type TurnEmitter = (event: TurnEvent) => void;

export interface TurnInput {
  readonly message: string;
  readonly history: PostChatBody['history'];
}

export type RunTurn = (
  ctx: RequestContext,
  input: TurnInput,
  emit: TurnEmitter,
  signal: AbortSignal,
) => Promise<void>;
