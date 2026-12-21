import {
  generateText,
  jsonSchema,
  tool,
  type LanguageModel,
  type ModelMessage,
  type ToolSet,
} from 'ai';
import {
  SurfaceSpecSchema,
  findPlaceholders,
  hasLooseDigits,
  type SurfaceSpec,
} from '@cartera/contracts';
import type { ToolRegistry } from '../tools/registry.js';
import type { ToolCaller, TurnPlanner } from './planner.js';
import { buildSystemPrompt } from './prompt.js';
import { toStrictJsonSchema } from './strict-schema.js';

export interface ModelPlannerDeps {
  readonly model: LanguageModel;
  readonly tools: ToolRegistry;
  /** Opciones propias del proveedor (por ejemplo, el esfuerzo de razonamiento). */
  readonly providerOptions?: Parameters<typeof generateText>[0]['providerOptions'];
  readonly maxSteps?: number;
  readonly maxOutputTokens?: number;
  readonly onUsage?: (usage: {
    steps: number;
    inputTokens: number | undefined;
    outputTokens: number | undefined;
    finishReason: string;
  }) => void;
}

const RENDER_SURFACE = 'render_surface';

/** Revisa lo que un modelo puede corregir si se le avisa: dígitos sueltos y referencias inventadas. */
function reviewSpec(spec: SurfaceSpec, knownRefs: ReadonlySet<string>): string | null {
  const texts = [spec.title];
  for (const block of spec.blocks) {
    if ('text' in block) texts.push(block.text);
    if ('data_ref' in block && !knownRefs.has(block.data_ref)) {
      return `El data_ref "${block.data_ref}" no existe en este turno. Usa solo los que devolvieron las herramientas.`;
    }
  }
  for (const text of texts) {
    if (hasLooseDigits(text)) {
      return `Este texto lleva dígitos y se descartaría: "${text}". Quita las cifras o cítalas con un marcador {{d1.campo}}.`;
    }
    for (const placeholder of findPlaceholders(text)) {
      if (!knownRefs.has(placeholder.ref)) {
        return `El marcador ${placeholder.raw} apunta a un data_ref que no existe en este turno.`;
      }
    }
  }
  return null;
}

/**
 * Planificador con modelo de lenguaje (AI SDK). El modelo solo ve resúmenes de los resultados y
 * solo puede proponer una superficie sin cifras; ejecutar herramientas, guardar los datos e
 * hidratar la superficie sigue siendo trabajo del servidor.
 */
export function createModelPlanner(deps: ModelPlannerDeps): TurnPlanner {
  const system = buildSystemPrompt();
  const maxSteps = deps.maxSteps ?? 5;

  return {
    mode: 'model',
    async plan(_ctx, input, caller: ToolCaller, signal) {
      const knownRefs = new Set<string>();
      let accepted: SurfaceSpec | null = null;
      let corrections = 0;

      const tools: ToolSet = {};
      for (const definition of deps.tools.values()) {
        tools[definition.name] = tool({
          description: definition.description,
          // El modelo ve el esquema sin límites numéricos (el modo estricto no los admite);
          // `caller.call` valida la entrada completa con el Zod de la herramienta.
          inputSchema: jsonSchema(toStrictJsonSchema(definition.inputSchema)),
          strict: true,
          execute: async (toolInput: unknown) => {
            const outcome = await caller.call(definition.name, toolInput);
            if (!outcome.ok) return { error: outcome.error };
            if (outcome.ref) knownRefs.add(outcome.ref);
            return { data_ref: outcome.ref, result: outcome.summary };
          },
        });
      }

      tools[RENDER_SURFACE] = tool({
        description:
          'Cierra el turno con la interfaz que verá la persona. Llámala una sola vez, al final.',
        inputSchema: SurfaceSpecSchema,
        execute: async (spec: SurfaceSpec) => {
          // Una sola corrección: si el segundo intento sigue mal, decide la hidratación.
          const problem = corrections < 1 ? reviewSpec(spec, knownRefs) : null;
          if (problem) {
            corrections += 1;
            return { accepted: false, problem };
          }
          accepted = spec;
          return { accepted: true };
        },
      });

      const messages: ModelMessage[] = [
        ...input.history.map((item) => ({ role: item.role, content: item.text })),
        { role: 'user', content: input.message },
      ];

      const result = await generateText({
        model: deps.model,
        system,
        messages,
        tools,
        stopWhen: ({ steps }) => accepted !== null || steps.length >= maxSteps,
        maxOutputTokens: deps.maxOutputTokens ?? 4000,
        maxRetries: 1,
        abortSignal: signal,
        ...(deps.providerOptions ? { providerOptions: deps.providerOptions } : {}),
      });

      deps.onUsage?.({
        steps: result.steps.length,
        inputTokens: result.totalUsage.inputTokens,
        outputTokens: result.totalUsage.outputTokens,
        finishReason: result.finishReason,
      });

      return accepted;
    },
  };
}
