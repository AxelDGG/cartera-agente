import { describe, expect, it, vi } from 'vitest';
import { SpeechError, createElevenLabsSynthesizer, withSpeechCache } from './speech-synthesizer.js';

const options = { apiKey: 'llave-de-prueba', voiceId: 'voz 1', model: 'eleven_flash_v2_5' };

describe('adaptador de ElevenLabs', () => {
  it('manda el texto con la llave en la cabecera y devuelve el audio en base64', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(
      async () => new Response(new Uint8Array([1, 2, 3]), { status: 200 }),
    );
    const speech = createElevenLabsSynthesizer({ ...options, fetch });

    const audio = await speech.synthesize('Tu cartera suma once millones de pesos.');

    expect(audio).toEqual({ media_type: 'audio/mpeg', base64: 'AQID' });
    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toBe(
      'https://api.elevenlabs.io/v1/text-to-speech/voz%201?output_format=mp3_44100_64',
    );
    expect(init?.method).toBe('POST');
    expect((init?.headers as Record<string, string>)['xi-api-key']).toBe('llave-de-prueba');
    expect(JSON.parse(String(init?.body))).toEqual({
      text: 'Tu cartera suma once millones de pesos.',
      model_id: 'eleven_flash_v2_5',
      language_code: 'es',
    });
  });

  it('un rechazo del proveedor es un SpeechError que no arrastra el cuerpo de la respuesta', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(
      async () =>
        new Response('{"detail":{"status":"quota_exceeded","xi":"dato interno"}}', { status: 401 }),
    );
    const speech = createElevenLabsSynthesizer({ ...options, fetch });

    const error = await speech.synthesize('Hola.').catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(SpeechError);
    expect((error as SpeechError).status).toBe(401);
    expect((error as SpeechError).message).not.toContain('dato interno');
  });

  it('una respuesta sin audio también es un error', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async () => new Response(null, { status: 200 }));
    const speech = createElevenLabsSynthesizer({ ...options, fetch });
    await expect(speech.synthesize('Hola.')).rejects.toBeInstanceOf(SpeechError);
  });
});

describe('memoria de frases', () => {
  it('la misma frase se sintetiza una sola vez y los fallos no se guardan', async () => {
    const synthesize = vi
      .fn<(text: string) => Promise<{ media_type: 'audio/mpeg'; base64: string }>>()
      .mockRejectedValueOnce(new SpeechError(500, 'falló'))
      .mockResolvedValue({ media_type: 'audio/mpeg', base64: 'AQID' });
    const speech = withSpeechCache({ synthesize });

    await expect(speech.synthesize('Hola.')).rejects.toBeInstanceOf(SpeechError);
    await speech.synthesize('Hola.');
    await speech.synthesize('Hola.');
    await speech.synthesize('Adiós.');
    expect(synthesize).toHaveBeenCalledTimes(3);
  });

  it('al llenarse suelta la frase más antigua', async () => {
    const synthesize = vi.fn(async () => ({ media_type: 'audio/mpeg' as const, base64: 'AQID' }));
    const speech = withSpeechCache({ synthesize }, 2);
    await speech.synthesize('uno');
    await speech.synthesize('dos');
    await speech.synthesize('tres');
    await speech.synthesize('uno');
    expect(synthesize).toHaveBeenCalledTimes(4);
  });
});
