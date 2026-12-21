import { describe, expect, it } from 'vitest';
import { loadEnv } from './env.js';

describe('loadEnv', () => {
  it('un parámetro opcional vacío cuenta como no configurado', () => {
    const env = loadEnv({ NODE_ENV: 'test', ELEVENLABS_AGENT_ID: '', ELEVENLABS_VOICE_ID: '' });
    expect(env.ELEVENLABS_AGENT_ID).toBeUndefined();
    expect(env.ELEVENLABS_VOICE_ID).toBeUndefined();
  });

  it('un valor inválido detiene el arranque con un mensaje claro', () => {
    expect(() => loadEnv({ PORT: 'no-es-un-puerto' })).toThrow(/Configuración inválida: PORT/);
  });
});
