'use client';

import { useChat } from '@ai-sdk/react';
import { DefaultChatTransport, type UIMessage } from 'ai';
import { useCallback, useId, useMemo, useState } from 'react';
import {
  ApiErrorSchema,
  CHAT_LIMITS,
  dataPartSchemas,
  type CarteraDataParts,
  type PostChatBody,
  type Surface,
  type TurnPart,
} from '@cartera/contracts';

type CarteraUIMessage = UIMessage<unknown, CarteraDataParts>;

/** Una pregunta y lo que el agente armó para responderla. */
export interface Turn {
  readonly id: string;
  readonly question: string;
  readonly surface: Surface | null;
  readonly meta: TurnPart | null;
}

export type AgentStatus = 'idle' | 'working' | 'error';

const DEFAULT_STATUS_LABEL = 'Revisando tu cartera';
const GENERIC_ERROR = 'No pudimos completar la respuesta. Intenta de nuevo.';

function textOf(message: CarteraUIMessage): string {
  const texts: string[] = [];
  for (const part of message.parts) {
    if (part.type === 'text') texts.push(part.text);
    // Del asistente solo viaja el título: nunca la superficie con sus cifras.
    else if (part.type === 'data-surface') texts.push(part.data.title);
  }
  return texts.join(' ').slice(0, CHAT_LIMITS.historyItemMaxChars);
}

/** El servidor recibe solo el texto del turno y un historial de texto recortado. */
function toRequestBody(messages: CarteraUIMessage[]): PostChatBody {
  const last = messages.at(-1);
  const history: PostChatBody['history'] = [];
  for (const message of messages.slice(0, -1)) {
    if (message.role === 'system') continue;
    const text = textOf(message);
    if (text) history.push({ role: message.role, text });
  }
  return {
    message: last ? textOf(last) : '',
    history: history.slice(-CHAT_LIMITS.historyMaxItems),
  };
}

const transport = new DefaultChatTransport<CarteraUIMessage>({
  api: '/api/v1/chat',
  prepareSendMessagesRequest: ({ messages }) => ({ body: toRequestBody(messages) }),
});

function toTurns(messages: CarteraUIMessage[]): Turn[] {
  const turns: Array<{ -readonly [Key in keyof Turn]: Turn[Key] }> = [];
  for (const message of messages) {
    if (message.role === 'user') {
      turns.push({ id: message.id, question: textOf(message), surface: null, meta: null });
      continue;
    }
    const current = turns.at(-1);
    if (message.role !== 'assistant' || !current) continue;
    for (const part of message.parts) {
      if (part.type === 'data-surface') current.surface = part.data;
      else if (part.type === 'data-turn') current.meta = part.data;
    }
  }
  return turns;
}

/** El stream trae errores con la forma `{ error, errorCode }`; lo demás se generaliza. */
function toErrorMessage(error: Error | undefined): string | null {
  if (!error) return null;
  try {
    const parsed = ApiErrorSchema.safeParse(JSON.parse(error.message));
    if (parsed.success) return parsed.data.error;
  } catch {
    // No era JSON: cae al mensaje genérico.
  }
  return GENERIC_ERROR;
}

/**
 * Fachada del agente para el resto del cliente. Oculta `useChat` y `UIMessage`: si mañana
 * cambia el transporte, cambia este archivo y nada más.
 *
 * El stream queda fuera de TanStack Query a propósito: un turno es un comando con costo,
 * no una lectura cacheable que convenga reintentar o refrescar.
 */
export function useAgentTurn() {
  const [statusLabel, setStatusLabel] = useState(DEFAULT_STATUS_LABEL);

  // Id estable entre servidor y cliente: sin él, el SDK genera uno aleatorio durante el
  // prerender y Next lo rechaza (un valor inestable rompería la hidratación).
  const chatId = useId();

  const chat = useChat<CarteraUIMessage>({
    id: chatId,
    transport,
    dataPartSchemas,
    onData: (part) => {
      if (part.type === 'data-status') setStatusLabel(part.data.label);
    },
  });

  const turns = useMemo(() => toTurns(chat.messages), [chat.messages]);

  const status: AgentStatus =
    chat.status === 'submitted' || chat.status === 'streaming'
      ? 'working'
      : chat.status === 'error'
        ? 'error'
        : 'idle';

  const { sendMessage } = chat;
  const ask = useCallback(
    (question: string) => {
      const text = question.trim().slice(0, CHAT_LIMITS.messageMaxChars);
      if (!text) return;
      setStatusLabel(DEFAULT_STATUS_LABEL);
      void sendMessage({ text });
    },
    [sendMessage],
  );

  return {
    status,
    statusLabel,
    turns,
    error: toErrorMessage(chat.error),
    ask,
    stop: chat.stop,
  };
}
