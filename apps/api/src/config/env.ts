import { z } from 'zod';

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(8787),
  /** `scripted` responde con el guion determinista y no necesita llave. */
  LLM_PROVIDER: z.enum(['anthropic', 'scripted']).default('scripted'),
  LLM_MODEL: z.string().min(1).default('claude-opus-5-5'),
  /** Esfuerzo de razonamiento. Bajo por defecto: armar una pantalla no pide más. */
  LLM_EFFORT: z.enum(['low', 'medium', 'high']).default('low'),
  ANTHROPIC_API_KEY: z.string().min(1).optional(),
  /** Orígenes de navegador autorizados a hacer POST, separados por coma. */
  ALLOWED_ORIGINS: z.string().default('http://localhost:3000'),
  RATE_LIMIT_PER_MINUTE: z.coerce.number().int().min(1).default(20),
  TURN_TIMEOUT_MS: z.coerce.number().int().min(1000).default(45_000),
  GIT_COMMIT: z.string().default('dev'),
});

export type Env = Omit<z.infer<typeof EnvSchema>, 'ALLOWED_ORIGINS'> & {
  ALLOWED_ORIGINS: readonly string[];
};

/** Valida el entorno al arrancar: un valor inválido detiene el servicio, no una petición. */
export function loadEnv(source: Record<string, string | undefined> = process.env): Env {
  const parsed = EnvSchema.safeParse(source);
  if (!parsed.success) {
    const detail = parsed.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Configuración inválida: ${detail}`);
  }
  if (parsed.data.LLM_PROVIDER === 'anthropic' && !parsed.data.ANTHROPIC_API_KEY) {
    throw new Error('Configuración inválida: LLM_PROVIDER=anthropic requiere ANTHROPIC_API_KEY.');
  }
  return {
    ...parsed.data,
    ALLOWED_ORIGINS: parsed.data.ALLOWED_ORIGINS.split(',')
      .map((origin) => origin.trim())
      .filter(Boolean),
  };
}
