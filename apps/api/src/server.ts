import { createAnthropic } from '@ai-sdk/anthropic';
import { createModelPlanner } from './agent/model-planner.js';
import { createNarrate, createSpeakPhrase } from './agent/narration.js';
import type { TurnPlanner } from './agent/planner.js';
import { createRunTurn } from './agent/run-turn.js';
import { createScriptedPlanner } from './agent/scripted-planner.js';
import { loadEnv, type Env } from './config/env.js';
import { systemClock } from './context.js';
import { createMemoryPortfolioRepository } from './data/portfolio-repository.js';
import { createSimulatedOutbox } from './data/reminder-outbox.js';
import {
  createElevenLabsSynthesizer,
  withSpeechCache,
  type SpeechSynthesizer,
} from './data/speech-synthesizer.js';
import { createApp } from './http/app.js';
import { createToolRegistry, type ToolRegistry } from './tools/registry.js';

// Punto de entrada del proceso: arma las dependencias y escucha un puerto.
// El servicio no sabe en qué nube corre.
const env = loadEnv();
const log = (entry: Record<string, unknown>) => console.log(JSON.stringify(entry));

function createPlanners(
  env: Env,
  tools: ToolRegistry,
): { planner: TurnPlanner; fallback?: TurnPlanner } {
  const scripted = createScriptedPlanner();
  if (env.LLM_PROVIDER !== 'anthropic' || !env.ANTHROPIC_API_KEY) return { planner: scripted };

  const anthropic = createAnthropic({ apiKey: env.ANTHROPIC_API_KEY });
  return {
    planner: createModelPlanner({
      model: anthropic(env.LLM_MODEL),
      tools,
      providerOptions: { anthropic: { effort: env.LLM_EFFORT } },
      onUsage: (usage) => log({ event: 'llm_usage', model: env.LLM_MODEL, ...usage }),
    }),
    // Si el modelo falla, tarda de más o se acaba el saldo, responde el guion y lo dice.
    fallback: scripted,
  };
}

/** Voz de proveedor, si está configurada. Sin ella habla el navegador de cada persona. */
function createSpeech(env: Env): SpeechSynthesizer | undefined {
  if (env.TTS_PROVIDER !== 'elevenlabs' || !env.ELEVENLABS_API_KEY || !env.ELEVENLABS_VOICE_ID) {
    return undefined;
  }
  return withSpeechCache(
    createElevenLabsSynthesizer({
      apiKey: env.ELEVENLABS_API_KEY,
      voiceId: env.ELEVENLABS_VOICE_ID,
      model: env.ELEVENLABS_MODEL,
    }),
  );
}

const repo = createMemoryPortfolioRepository();
const tools = createToolRegistry();
const runTurn = createRunTurn({
  repo,
  tools,
  ...createPlanners(env, tools),
  timeoutMs: env.TURN_TIMEOUT_MS,
  log,
});

const voice = { speech: createSpeech(env), maxSpeechChars: env.TTS_MAX_CHARS, log };

const app = createApp({
  env,
  clock: systemClock,
  repo,
  outbox: createSimulatedOutbox(log),
  runTurn,
  narrate: createNarrate({ repo, tools, ...voice }),
  speakPhrase: createSpeakPhrase(voice),
  log,
});

app.listen(env.PORT, () => {
  log({
    event: 'listening',
    port: env.PORT,
    llm_provider: env.LLM_PROVIDER,
    llm_model: env.LLM_MODEL,
    tts_provider: env.TTS_PROVIDER,
  });
});
