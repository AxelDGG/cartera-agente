import { isFarewell } from '@cartera/contracts';

/**
 * Qué hacer con un mensaje de la persona en la llamada en tiempo real. Función pura aparte del
 * hook para poder probarla sin micrófono ni proveedor.
 *
 * - `ignore`: vacío, o una petición nuestra al agente que el proveedor devuelve como si la
 *   hubiera dicho la persona (empiezan con `{`).
 * - `farewell`: se despide; el agente contesta y la llamada se cuelga sola.
 * - `question`: cualquier otra cosa; se manda como pregunta y se arma la respuesta en pantalla.
 */
export type RealtimeUserMessage = 'ignore' | 'farewell' | 'question';

export function classifyUserMessage(text: string): RealtimeUserMessage {
  const trimmed = text.trim();
  if (!trimmed || trimmed.startsWith('{')) return 'ignore';
  return isFarewell(trimmed) ? 'farewell' : 'question';
}
