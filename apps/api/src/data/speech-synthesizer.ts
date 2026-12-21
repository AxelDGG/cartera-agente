import type { SpeechAudio } from '@cartera/contracts';

/**
 * Puerto de voz: convierte en audio un texto que ya redactó el servidor. Quien lo usa nunca le
 * pasa texto que venga del navegador; por eso no hay una ruta HTTP que lo exponga tal cual.
 */
export interface SpeechSynthesizer {
  synthesize(text: string, signal?: AbortSignal): Promise<SpeechAudio>;
}

/** El proveedor de voz falló o rechazó la petición (cuota, plan, llave). */
export class SpeechError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'SpeechError';
  }
}

export interface ElevenLabsOptions {
  readonly apiKey: string;
  readonly voiceId: string;
  readonly model: string;
  readonly timeoutMs?: number;
  /** Se inyecta en pruebas para no salir a la red. */
  readonly fetch?: typeof globalThis.fetch;
}

const ELEVENLABS_URL = 'https://api.elevenlabs.io/v1/text-to-speech';
/** MP3 a 64 kbps: una frase de diez segundos pesa unos 80 KB y la voz no pierde nada audible. */
const OUTPUT_FORMAT = 'mp3_44100_64';

/**
 * Adaptador de ElevenLabs por su API REST. El texto que recibe ya trae las cifras en palabras
 * (`domain/spoken.ts`), así que el proveedor no tiene que interpretar ningún número: lo que
 * suena es exactamente lo que el servidor escribió.
 */
export function createElevenLabsSynthesizer(options: ElevenLabsOptions): SpeechSynthesizer {
  const request = options.fetch ?? globalThis.fetch;
  const timeoutMs = options.timeoutMs ?? 8_000;

  return {
    async synthesize(text, signal) {
      const timeout = AbortSignal.timeout(timeoutMs);
      const response = await request(
        `${ELEVENLABS_URL}/${encodeURIComponent(options.voiceId)}?output_format=${OUTPUT_FORMAT}`,
        {
          method: 'POST',
          headers: {
            'xi-api-key': options.apiKey,
            'content-type': 'application/json',
            accept: 'audio/mpeg',
          },
          body: JSON.stringify({ text, model_id: options.model, language_code: 'es' }),
          signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
        },
      );
      if (!response.ok) {
        // El cuerpo del error puede citar la llave o la cuenta: no se propaga ni se registra.
        throw new SpeechError(response.status, `El proveedor de voz respondió ${response.status}.`);
      }
      const bytes = Buffer.from(await response.arrayBuffer());
      if (bytes.length === 0) throw new SpeechError(502, 'El proveedor de voz no devolvió audio.');
      return { media_type: 'audio/mpeg', base64: bytes.toString('base64') };
    },
  };
}

/**
 * Memoria por instancia: la misma frase no se paga dos veces. Las frases fijas de la llamada y
 * las explicaciones de las preguntas sugeridas se repiten mucho en una demo.
 */
export function withSpeechCache(inner: SpeechSynthesizer, maxEntries = 200): SpeechSynthesizer {
  const cache = new Map<string, SpeechAudio>();
  return {
    async synthesize(text, signal) {
      const hit = cache.get(text);
      if (hit) return hit;
      const audio = await inner.synthesize(text, signal);
      if (cache.size >= maxEntries) {
        const oldest = cache.keys().next().value;
        if (oldest !== undefined) cache.delete(oldest);
      }
      cache.set(text, audio);
      return audio;
    },
  };
}
