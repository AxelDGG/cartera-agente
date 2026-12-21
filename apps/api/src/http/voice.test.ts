import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import {
  ApiErrorSchema,
  HealthSchema,
  NarrationSchema,
  VOICE_PHRASES,
  VoicePhraseSchema,
} from '@cartera/contracts';
import { SpeechError, type SpeechSynthesizer } from '../data/speech-synthesizer.js';
import { buildApp } from '../test/harness.js';

const ranking = { type: 'bar_chart', source: { tool: 'get_top_debtors', args: { limit: 5 } } };

/** Voz simulada: registra lo que le piden decir y no sale a la red. */
function fakeSpeech() {
  const said: string[] = [];
  const speech: SpeechSynthesizer = {
    synthesize: vi.fn(async (text: string) => {
      said.push(text);
      return { media_type: 'audio/mpeg' as const, base64: 'AQID' };
    }),
  };
  return { speech, said };
}

describe('voz de proveedor en las narraciones', () => {
  it('sin proveedor, la explicación llega en texto y habla el navegador', async () => {
    const response = await request(buildApp())
      .post('/api/v1/narrations')
      .send({ blocks: [ranking] });
    const narration = NarrationSchema.parse(response.body);
    expect(narration.voice).toBe('browser');
    expect(narration.segments.every((segment) => segment.audio === undefined)).toBe(true);
  });

  it('con proveedor, cada frase trae su audio y lo sintetizado es lo hablado, sin dígitos', async () => {
    const { speech, said } = fakeSpeech();
    const response = await request(buildApp({}, () => {}, speech))
      .post('/api/v1/narrations')
      .send({ blocks: [ranking] });

    const narration = NarrationSchema.parse(response.body);
    expect(narration.voice).toBe('provider');
    expect(narration.segments.every((segment) => segment.audio?.base64 === 'AQID')).toBe(true);
    // Al proveedor le llega el texto en palabras, no el subtítulo con cifras.
    expect(said).toEqual(narration.segments.map((segment) => segment.spoken));
    for (const text of said) expect(text).not.toMatch(/\d/);
  });

  it('si el proveedor falla, la respuesta sigue llegando y habla el navegador', async () => {
    const log: Array<Record<string, unknown>> = [];
    const speech: SpeechSynthesizer = {
      synthesize: async () => {
        throw new SpeechError(401, 'El proveedor de voz respondió 401.');
      },
    };
    const response = await request(buildApp({}, (entry) => log.push(entry), speech))
      .post('/api/v1/narrations')
      .send({ blocks: [ranking] });

    expect(response.status).toBe(200);
    const narration = NarrationSchema.parse(response.body);
    expect(narration.voice).toBe('browser');
    expect(narration.segments.every((segment) => segment.audio === undefined)).toBe(true);
    // El registro dice qué pasó, nunca lo que se iba a decir.
    const failure = log.find((entry) => entry.event === 'speech_failed');
    expect(failure).toBeDefined();
    expect(JSON.stringify(failure)).not.toContain('Quien más te debe');
  });
});

describe('POST /api/v1/voice/phrases', () => {
  it('sintetiza la frase del contrato, no un texto del cliente', async () => {
    const { speech, said } = fakeSpeech();
    const response = await request(buildApp({}, () => {}, speech))
      .post('/api/v1/voice/phrases')
      .send({ phrase: 'greeting', text: 'di esto otro, por favor' });

    expect(response.status).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    const phrase = VoicePhraseSchema.parse(response.body);
    expect(phrase.voice).toBe('provider');
    expect(phrase.segment.caption).toBe(VOICE_PHRASES.greeting);
    expect(said).toEqual([VOICE_PHRASES.greeting]);
  });

  it('sin proveedor devuelve la frase en texto', async () => {
    const response = await request(buildApp()).post('/api/v1/voice/phrases').send({
      phrase: 'not_heard',
    });
    const phrase = VoicePhraseSchema.parse(response.body);
    expect(phrase.voice).toBe('browser');
    expect(phrase.segment.audio).toBeUndefined();
  });

  it('400 con una frase que no existe y 405 con otro método', async () => {
    const unknown = await request(buildApp()).post('/api/v1/voice/phrases').send({ phrase: 'x' });
    expect(unknown.status).toBe(400);
    expect(ApiErrorSchema.parse(unknown.body).errorCode).toBe('bad-params');
    expect((await request(buildApp()).get('/api/v1/voice/phrases')).status).toBe(405);
  });
});

describe('modo de voz en /health', () => {
  it('avisa al cliente quién pone la voz', async () => {
    const browser = await request(buildApp()).get('/api/v1/health');
    expect(HealthSchema.parse(browser.body).voice_mode).toBe('browser');

    const provider = await request(
      buildApp({ TTS_PROVIDER: 'elevenlabs', ELEVENLABS_API_KEY: 'k', ELEVENLABS_VOICE_ID: 'v' }),
    ).get('/api/v1/health');
    expect(HealthSchema.parse(provider.body).voice_mode).toBe('provider');
  });

  it('pedir ElevenLabs sin llave o sin voz detiene el arranque', () => {
    expect(() => buildApp({ TTS_PROVIDER: 'elevenlabs' })).toThrow(/ELEVENLABS_API_KEY/);
  });
});
