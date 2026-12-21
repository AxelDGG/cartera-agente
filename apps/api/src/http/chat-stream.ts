import type { ServerResponse } from 'node:http';
import { createUIMessageStream, pipeUIMessageStreamToResponse, type UIMessage } from 'ai';
import type { ApiError, CarteraDataParts } from '@cartera/contracts';
import type { TurnEmitter } from '../agent/turn.js';

export type CarteraUIMessage = UIMessage<unknown, CarteraDataParts>;

const STREAM_FAILED: ApiError = {
  error: 'No pudimos completar la respuesta. Intenta de nuevo.',
  errorCode: 'provider-unavailable',
};

/**
 * Serializa los eventos del turno al protocolo de stream del AI SDK (SSE).
 * - `data-status` es transitoria: no queda en el mensaje, solo anima el estado.
 * - `data-surface` lleva `id`, así el cliente la reconcilia si se reenvía.
 * Tras el 200 ya no se puede cambiar el estado HTTP: un fallo viaja como evento de error
 * con la misma forma `{ error, errorCode }`.
 */
export async function pipeTurn(
  response: ServerResponse,
  run: (emit: TurnEmitter) => Promise<void>,
): Promise<void> {
  const stream = createUIMessageStream<CarteraUIMessage>({
    execute: async ({ writer }) => {
      await run((event) => {
        switch (event.type) {
          case 'status':
            writer.write({ type: 'data-status', data: event.status, transient: true });
            break;
          case 'surface':
            writer.write({
              type: 'data-surface',
              id: event.surface.surface_id,
              data: event.surface,
            });
            break;
          case 'done':
            writer.write({ type: 'data-turn', data: event.turn });
            break;
        }
      });
    },
    onError: () => JSON.stringify(STREAM_FAILED),
  });

  await pipeUIMessageStreamToResponse({
    response,
    stream,
    headers: { 'Cache-Control': 'no-cache, no-transform', 'X-Accel-Buffering': 'no' },
  });
}
