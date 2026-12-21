import { z } from 'zod';

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(8787),
  /** `scripted` responde con el guion determinista y no necesita llave. */
  LLM_PROVIDER: z.enum(['anthropic', 'scripted']).default('scripted'),
  /** Sonnet: responde una pregunta en unos cinco segundos a la mitad del costo de Opus. */
  LLM_MODEL: z.string().min(1).default('claude-sonnet-5-5'),
  /** Esfuerzo de razonamiento. Bajo por defecto: armar una pantalla no pide más. */
  LLM_EFFORT: z.enum(['low', 'medium', 'high']).default('low'),
  ANTHROPIC_API_KEY: z.string().min(1).optional(),
  /** Orígenes de navegador autorizados a hacer POST, separados por coma. */
  ALLOWED_ORIGINS: z.string().default('http://localhost:3000'),
  RATE_LIMIT_PER_MINUTE: z.coerce.number().int().min(1).default(20),
  TURN_TIMEOUT_MS: z.coerce.number().int().min(1000).default(45_000),
  GIT_COMMIT: z.string().default('dev'),
  /** `browser`: el servidor manda texto y habla el navegador. `elevenlabs`: manda el audio. */
  TTS_PROVIDER: z.enum(['browser', 'elevenlabs']).default('browser'),
  ELEVENLABS_API_KEY: z.string().min(1).optional(),
  ELEVENLABS_VOICE_ID: z.string().min(1).optional(),
  ELEVENLABS_MODEL: z.string().min(1).default('eleven_flash_v2_5'),
  /** Agente de voz de ElevenLabs para la llamada en tiempo real. Sin él, la llamada es por turnos. */
  ELEVENLABS_AGENT_ID: z.string().min(1).optional(),
  /** Secreto con el que el agente de voz se identifica al usar este servidor como su modelo. */
  VOICE_AGENT_SECRET: z.string().min(16).optional(),
  /** Tope de caracteres sintetizados por petición: la voz de proveedor se cobra por carácter. */
  TTS_MAX_CHARS: z.coerce.number().int().min(50).default(700),
});

export type Env = Omit<z.infer<typeof EnvSchema>, 'ALLOWED_ORIGINS'> & {
  ALLOWED_ORIGINS: readonly string[];
};

/** Valida el entorno al arrancar: un valor inválido detiene el servicio, no una petición. */
export function loadEnv(source: Record<string, string | undefined> = process.env): Env {
  // Un valor vacío es "no configurado": así llegan los parámetros opcionales de la plantilla de
  // despliegue que no se llenaron.
  const present = Object.fromEntries(Object.entries(source).filter(([, value]) => value !== ''));
  const parsed = EnvSchema.safeParse(present);
  if (!parsed.success) {
    const detail = parsed.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Configuración inválida: ${detail}`);
  }
  if (parsed.data.LLM_PROVIDER === 'anthropic' && !parsed.data.ANTHROPIC_API_KEY) {
    throw new Error('Configuración inválida: LLM_PROVIDER=anthropic requiere ANTHROPIC_API_KEY.');
  }
  if (
    parsed.data.TTS_PROVIDER === 'elevenlabs' &&
    !(parsed.data.ELEVENLABS_API_KEY && parsed.data.ELEVENLABS_VOICE_ID)
  ) {
    throw new Error(
      'Configuración inválida: TTS_PROVIDER=elevenlabs requiere ELEVENLABS_API_KEY y ELEVENLABS_VOICE_ID.',
    );
  }
  return {
    ...parsed.data,
    ALLOWED_ORIGINS: parsed.data.ALLOWED_ORIGINS.split(',')
      .map((origin) => origin.trim())
      .filter(Boolean),
  };
}
