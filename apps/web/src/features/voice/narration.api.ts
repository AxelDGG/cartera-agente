import {
  NARRATION_LIMITS,
  NarrationSchema,
  VoicePhraseSchema,
  VoiceSessionSchema,
  type CreateNarrationBody,
  type Surface,
  type VoicePhraseId,
} from '@cartera/contracts';
import { request } from '@/shared/api/http';

/**
 * De una respuesta en pantalla viaja solo qué bloques tiene y de dónde salió cada uno. Las
 * cifras no viajan: el servidor vuelve a consultar y redacta la explicación.
 */
export function narratableBlocks(surface: Surface): CreateNarrationBody['blocks'] {
  const blocks: CreateNarrationBody['blocks'] = [];
  for (const block of surface.blocks) {
    if ('source' in block) blocks.push({ type: block.type, source: block.source });
  }
  return blocks.slice(0, NARRATION_LIMITS.maxBlocks);
}

export const narrationApi = {
  create: (body: CreateNarrationBody, signal?: AbortSignal) =>
    request('/narrations', NarrationSchema, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      ...(signal ? { signal } : {}),
    }),
  /** Credencial de corta vida para abrir una llamada en tiempo real con el agente de voz. */
  session: () => request('/voice/sessions', VoiceSessionSchema, { method: 'POST' }),
  /** Una frase fija de la llamada, dicha por la voz de proveedor. Viaja solo cuál frase es. */
  phrase: (phrase: VoicePhraseId, signal?: AbortSignal) =>
    request('/voice/phrases', VoicePhraseSchema, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ phrase }),
      ...(signal ? { signal } : {}),
    }),
};
