import type { Surface, TurnPart } from '@cartera/contracts';
import { createNarrate, createSpeakPhrase } from '../agent/narration.js';
import { createRunTurn, type RunTurnDeps } from '../agent/run-turn.js';
import { createScriptedPlanner } from '../agent/scripted-planner.js';
import type { TurnEvent, TurnInput } from '../agent/turn.js';
import { loadEnv } from '../config/env.js';
import { createRequestContext, type RequestContext } from '../context.js';
import { createMemoryPortfolioRepository } from '../data/portfolio-repository.js';
import { createSimulatedOutbox } from '../data/reminder-outbox.js';
import type { SpeechSynthesizer } from '../data/speech-synthesizer.js';
import { createApp } from '../http/app.js';
import { createToolRegistry } from '../tools/registry.js';

/** Reloj fijo de las pruebas: 21 de diciembre de 2026, mediodía en Ciudad de México. */
export const FIXED_NOW = new Date('2026-12-21T18:00:00.000Z');
export const fixedClock = { now: () => FIXED_NOW };

export function testContext(requestId = 'test'): RequestContext {
  return createRequestContext({ request_id: requestId, clock: fixedClock });
}

export function buildRunTurn(overrides: Partial<RunTurnDeps> = {}) {
  const repo = overrides.repo ?? createMemoryPortfolioRepository();
  return {
    repo,
    runTurn: createRunTurn({
      repo,
      tools: createToolRegistry(),
      planner: createScriptedPlanner(),
      timeoutMs: 5_000,
      ...overrides,
    }),
  };
}

export function buildApp(
  env: Record<string, string> = {},
  log: (entry: Record<string, unknown>) => void = () => {},
  speech?: SpeechSynthesizer,
  fetch?: typeof globalThis.fetch,
) {
  const { repo, runTurn } = buildRunTurn();
  return createApp({
    env: loadEnv({ NODE_ENV: 'test', ...env }),
    clock: fixedClock,
    repo,
    outbox: createSimulatedOutbox(log),
    runTurn,
    ...(fetch ? { fetch } : {}),
    narrate: createNarrate({ repo, tools: createToolRegistry(), speech, log }),
    speakPhrase: createSpeakPhrase({ speech, log }),
    log,
  });
}

/** Corre un turno y devuelve lo que emitió, ya separado. */
export async function runAndCollect(
  runTurn: ReturnType<typeof buildRunTurn>['runTurn'],
  message: string,
  history: TurnInput['history'] = [],
): Promise<{ events: TurnEvent[]; surface: Surface; turn: TurnPart }> {
  const events: TurnEvent[] = [];
  await runTurn(
    testContext(),
    { message, history },
    (event) => events.push(event),
    new AbortController().signal,
  );
  const surface = events.find((event) => event.type === 'surface');
  const turn = events.find((event) => event.type === 'done');
  if (surface?.type !== 'surface' || turn?.type !== 'done') {
    throw new Error('El turno no emitió superficie y cierre.');
  }
  return { events, surface: surface.surface, turn: turn.turn };
}
