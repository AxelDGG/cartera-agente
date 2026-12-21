'use client';

import {
  ArrowUp,
  BellRing,
  CalendarClock,
  Clock,
  Mic,
  Square,
  TrendingUp,
  Users,
  Volume2,
  type LucideIcon,
} from 'lucide-react';
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
  type ReactNode,
} from 'react';
import { CHAT_LIMITS, type Reminder, type SurfaceAction } from '@cartera/contracts';
import { useQuery } from '@tanstack/react-query';
import { AnimatePresence, type Variants } from 'motion/react';
import * as m from 'motion/react-m';
import { questionHistory, useQuestionHistory } from '@/features/agent/question-history';
import { useAgentTurn, type Turn } from '@/features/agent/use-agent-turn';
import {
  ConfirmReminderDialog,
  type ReminderRequest,
} from '@/features/reminders/confirm-reminder-dialog';
import { captureToSaved } from '@/features/saved/capture';
import { chartId, savedCharts, useSavedCharts } from '@/features/saved/saved-charts';
import { SurfaceSkeleton } from '@/features/surface/surface-skeleton';
import { SurfaceView } from '@/features/surface/surface-view';
import { reminderKey, type ChartTools, type Entrance } from '@/features/surface/types';
import { healthQueryOptions } from '@/features/system/system.api';
import { useDictation } from '@/features/voice/use-dictation';
import { useVoice } from '@/features/voice/use-voice';
import { useRealtimeCall } from '@/features/voice/use-realtime-call';
import { VoiceCard } from '@/features/voice/voice-card';
import { usePrefersReducedMotion } from '@/shared/lib/use-reduced-motion';
import { ListeningMic, RingingPhone, Ripple } from '@/shared/ui/animated-icons';
import { SPRING } from '@/shared/ui/motion-provider';

/** El chip muestra una etiqueta corta para caber en una fila; al agente le llega la pregunta completa. */
const SUGGESTIONS: ReadonlyArray<{ label: string; prompt: string; icon: LucideIcon }> = [
  { label: '¿Quién me debe más?', prompt: '¿Quién me debe más?', icon: Users },
  {
    label: '¿Qué vence esta semana?',
    prompt: '¿Qué facturas vencen esta semana?',
    icon: CalendarClock,
  },
  {
    label: '¿Cómo va mi cobranza?',
    prompt: '¿Cómo va mi cobranza contra el mes pasado?',
    icon: TrendingUp,
  },
  {
    label: 'Recordatorio a mi mayor deudor',
    prompt: 'Prepárale un recordatorio a mi mayor deudor',
    icon: BellRing,
  },
];

/**
 * Entrada de las respuestas. Por defecto, en cascada y con las gráficas dibujándose. Las otras
 * variantes siguen disponibles para comparar con `?anim=a|b|c|d` en la URL:
 * a: todo junto · b: cascada · c: construcción · d: silueta mientras piensa + construcción.
 */
const DEFAULT_VARIANT = { entrance: 'draw', skeleton: false } as const;
const VARIANTS: Record<string, { entrance: Entrance; skeleton: boolean }> = {
  a: { entrance: 'fade', skeleton: false },
  b: { entrance: 'cascade', skeleton: false },
  c: { entrance: 'build', skeleton: false },
  d: { entrance: 'build', skeleton: true },
};

const noSubscription = () => () => {};

function useEntranceVariant() {
  const key = useSyncExternalStore(
    noSubscription,
    () => new URLSearchParams(window.location.search).get('anim') ?? '',
    () => '',
  );
  return VARIANTS[key] ?? DEFAULT_VARIANT;
}

/**
 * Fila de accesos rápidos en una sola línea, sin rótulo visible: los chips se explican solos y
 * la lista conserva su nombre para lectores de pantalla. Si no caben, la fila se desplaza a lo
 * ancho y su borde derecho se desvanece para insinuar que hay más.
 */
function ChipRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    // El relleno vertical deja sitio a la sombra de los chips: una fila con scroll recorta lo
    // que sobresale.
    <ul
      aria-label={label}
      className="-mx-6 flex [scrollbar-width:none] gap-2 overflow-x-auto [mask-image:linear-gradient(to_right,black_calc(100%-2.5rem),transparent)] py-1.5 pr-10 pl-6 md:mx-0 md:pl-0.5 [&::-webkit-scrollbar]:hidden"
    >
      {children}
    </ul>
  );
}

/**
 * Fila del historial. Al aparecer abre su alto y al borrarse primero salen los chips, de
 * derecha a izquierda, y luego se cierra: lo de abajo se recorre en vez de brincar. El margen
 * negativo absorbe el `gap-3` de la columna, que si no quedaría como hueco al final.
 */
const HISTORY_ROW: Variants = {
  hidden: {
    height: 0,
    marginTop: -12,
    transition: {
      ...SPRING.settle,
      when: 'afterChildren',
      staggerChildren: 0.03,
      staggerDirection: -1,
    },
  },
  shown: {
    height: 'auto',
    marginTop: 0,
    transition: { ...SPRING.settle, when: 'beforeChildren', staggerChildren: 0.03 },
  },
};
const HISTORY_CHIP: Variants = {
  hidden: { opacity: 0, scale: 0.9, transition: { duration: 0.12 } },
  shown: { opacity: 1, scale: 1, transition: SPRING.pop },
};

/** Busca en el hilo el borrador al que se refiere una acción, para mostrarlo al confirmar. */
function findDraft(turns: readonly Turn[], payload: ReminderRequest['payload']) {
  const key = reminderKey(payload);
  for (const turn of turns) {
    for (const block of turn.surface?.blocks ?? []) {
      if (block.type === 'reminder_draft' && reminderKey(block.draft) === key) return block.draft;
    }
  }
  return null;
}

/**
 * Única isla de cliente de la página. Compone las funcionalidades: el agente pregunta, la
 * superficie pinta y pide acciones, y los recordatorios confirman y ejecutan por REST.
 */
export function Workspace() {
  const { status, statusLabel, turns, error, ask: sendToAgent, stop } = useAgentTurn();
  const working = status === 'working';
  const history = useQuestionHistory();
  // Las sugerencias ya tienen su fila: aquí va solo lo que la persona escribió o dictó.
  const recent = history.filter(
    (question) => !SUGGESTIONS.some((item) => item.prompt === question),
  );
  const saved = useSavedCharts();
  const savedIds = useMemo(() => new Set(saved.map((item) => item.id)), [saved]);
  const reducedMotion = usePrefersReducedMotion();

  /**
   * `remember` distingue lo que la persona escribió de lo que disparó un botón: las
   * sugerencias y las acciones de una tabla no entran a su historial.
   */
  function ask(question: string, remember = false) {
    sendToAgent(question);
    if (remember) questionHistory.add(question);
  }
  const [draft, setDraft] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  /** Lo que ya estaba escrito al empezar a dictar: lo dictado se agrega, no lo reemplaza. */
  const dictationBaseRef = useRef('');
  const dictation = useDictation({
    onTranscript: (spoken) => {
      const base = dictationBaseRef.current;
      setDraft(
        `${base}${base && spoken ? ' ' : ''}${spoken}`.slice(0, CHAT_LIMITS.messageMaxChars),
      );
    },
    // No se envía solo: la persona revisa lo transcrito y decide.
    onEnd: () => inputRef.current?.focus(),
  });

  // Lo dicho en una llamada es una pregunta de la persona: también entra a su historial.
  // Quién pone la voz lo dice el servidor: con proveedor, el audio llega ya sintetizado.
  const { data: health } = useQuery(healthQueryOptions());
  const voice = useVoice({
    turns,
    working,
    ask: (question) => ask(question, true),
    providerVoice: health?.voice_mode === 'provider',
  });
  // Con agente de voz configurado, la llamada es en tiempo real; si el proveedor no responde
  // (sin minutos, sin red), cae a la llamada por turnos.
  const realtimeCall = health?.call_mode === 'realtime';
  const live = useRealtimeCall({
    turns,
    working,
    ask: (question) => ask(question, true),
    onUnavailable: () => voice.startCall(),
  });
  const voiceActive = voice.phase !== 'idle' || live.active || Boolean(live.error);

  function toggleDictation() {
    if (dictation.listening) {
      dictation.stop();
      return;
    }
    dictationBaseRef.current = draft.trimEnd();
    dictation.start();
  }
  /** Cuántas llamadas se han iniciado: cada una hace timbrar el icono del teléfono. */
  const [rings, setRings] = useState(0);
  const [request, setRequest] = useState<ReminderRequest | null>(null);
  const [sent, setSent] = useState<readonly Reminder[]>([]);
  const lastTurnRef = useRef<HTMLElement>(null);
  const variant = useEntranceVariant();

  const sentReminders = useMemo(() => new Set(sent.map(reminderKey)), [sent]);

  // Al llegar una pregunta nueva, se lleva a la vista sin mover el foco.
  const turnCount = turns.length;
  useEffect(() => {
    if (turnCount === 0) return;
    // `scroll-behavior` de CSS no alcanza a esta llamada: el movimiento reducido se decide aquí.
    lastTurnRef.current?.scrollIntoView({
      block: 'start',
      behavior: reducedMotion ? 'auto' : 'smooth',
    });
  }, [turnCount, reducedMotion]);

  function onAction(action: SurfaceAction) {
    if (action.type === 'ask') {
      ask(action.prompt);
      return;
    }
    const target = findDraft(turns, action.payload);
    if (target) setRequest({ payload: action.payload, draft: target });
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (working) return;
    dictation.cancel();
    ask(draft, true);
    setDraft('');
  }

  /** Guardar y descargar gráficas de un turno: aquí se une la superficie con las guardadas. */
  function chartTools(turn: Turn): ChartTools {
    const asOf = turn.surface?.as_of ?? null;
    return {
      asOf,
      isSaved: (block) => savedIds.has(chartId(block)),
      toggleSaved: (block, origin) => {
        const result = savedCharts.toggle({ block, question: turn.question, asOf });
        if (result === 'saved') captureToSaved(origin);
        return result;
      },
    };
  }

  const lastSurfaceTitle = turns.at(-1)?.surface?.title;

  return (
    <div className="flex flex-col gap-10">
      {/* Una sola región viva y persistente: así el primer estado de cada turno sí se anuncia. */}
      <p role="status" className="sr-only">
        {working ? statusLabel : lastSurfaceTitle ? `Respuesta lista: ${lastSurfaceTitle}.` : ''}
      </p>

      <div className="flex flex-col gap-3">
        <form
          onSubmit={submit}
          className="flex items-center gap-2 rounded-full border border-border bg-card py-1.5 pr-1.5 pl-5 shadow-input focus-within:border-primary"
        >
          <label htmlFor="question" className="sr-only">
            Pregúntale a tu cartera
          </label>
          <input
            id="question"
            ref={inputRef}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            maxLength={CHAT_LIMITS.messageMaxChars}
            placeholder={dictation.listening ? 'Escuchando…' : 'Pregunta sobre tu cobranza…'}
            autoComplete="off"
            className="h-10 min-w-0 flex-1 bg-transparent text-base text-ink outline-none placeholder:text-muted-foreground"
          />
          {dictation.supported ? (
            <button
              type="button"
              onClick={toggleDictation}
              disabled={working || voiceActive}
              aria-pressed={dictation.listening}
              aria-label={dictation.listening ? 'Detener dictado' : 'Dictar pregunta'}
              title="Dicta tu pregunta. El audio lo transcribe tu navegador; nuestro servidor no lo recibe."
              className={`group relative grid size-10 shrink-0 place-items-center rounded-full transition-colors duration-150 disabled:opacity-50 ${
                dictation.listening
                  ? 'bg-primary-soft text-primary'
                  : 'text-subtle hover:bg-muted hover:text-ink'
              }`}
            >
              {dictation.listening ? (
                <>
                  {/* Mientras escucha se ve el micrófono vivo; al apuntarle, el cuadro de
                      detener dice qué hará el clic. */}
                  <Ripple />
                  <ListeningMic className="size-5 group-hover:hidden" />
                  <Square aria-hidden className="hidden size-4 fill-current group-hover:block" />
                </>
              ) : (
                <Mic aria-hidden className="size-5" />
              )}
            </button>
          ) : null}
          {voice.canCall || realtimeCall ? (
            <button
              type="button"
              onClick={() => {
                dictation.cancel();
                setRings((count) => count + 1);
                if (realtimeCall) void live.start();
                else voice.startCall();
              }}
              disabled={working || voiceActive}
              aria-label="Llamar al agente"
              title="Habla con el agente: te explica la respuesta y escucha tu siguiente pregunta."
              className="grid size-10 shrink-0 place-items-center rounded-full text-subtle transition-colors duration-150 hover:bg-muted hover:text-ink disabled:opacity-50"
            >
              <RingingPhone ring={rings} className="size-5" />
            </button>
          ) : null}
          <button
            type="submit"
            disabled={working || !draft.trim()}
            aria-label="Enviar pregunta"
            className="grid size-10 shrink-0 place-items-center rounded-full bg-ink text-primary-foreground transition-transform duration-150 active:scale-[0.97] disabled:opacity-50"
          >
            <ArrowUp aria-hidden className="size-5" />
          </button>
        </form>

        {dictation.error ? (
          <p role="status" className="px-5 text-sm text-overdue-foreground">
            {dictation.error}
          </p>
        ) : null}

        <ChipRow label="Sugerencias">
          {SUGGESTIONS.map(({ label, prompt, icon: Icon }) => (
            <li key={prompt} className="shrink-0">
              <button
                type="button"
                disabled={working}
                onClick={() => ask(prompt)}
                title={prompt}
                className="group inline-flex h-9 items-center gap-1.5 rounded-full bg-card pr-3.5 pl-3 text-sm font-medium whitespace-nowrap text-ink shadow-ring transition-[background-color,transform] duration-150 hover:bg-muted active:scale-[0.97] disabled:opacity-50"
              >
                <Icon
                  aria-hidden
                  className="size-4 text-muted-foreground transition-colors duration-150 group-hover:text-primary"
                />
                {label}
              </button>
            </li>
          ))}
        </ChipRow>

        <AnimatePresence initial={false}>
          {recent.length > 0 ? (
            // Recorta solo hacia abajo mientras abre o cierra; los márgenes laterales replican
            // los de la fila para no comerse su desplazamiento a lo ancho.
            <m.div
              key="history"
              className="-mx-6 overflow-hidden px-6 md:mx-0 md:px-0"
              variants={HISTORY_ROW}
              initial="hidden"
              animate="shown"
              exit="hidden"
            >
              <ChipRow label="Tu historial">
                {recent.map((question) => (
                  <m.li key={question} variants={HISTORY_CHIP} className="shrink-0">
                    <button
                      type="button"
                      data-chip="history"
                      disabled={working}
                      onClick={() => ask(question, true)}
                      title={question}
                      className="inline-flex h-9 max-w-[18rem] items-center gap-1.5 rounded-full bg-muted pr-3.5 pl-3 text-sm whitespace-nowrap text-ink transition-[background-color,transform] duration-150 hover:bg-border active:scale-[0.97] disabled:opacity-50"
                    >
                      <Clock aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
                      <span className="truncate">{question}</span>
                    </button>
                  </m.li>
                ))}
                <m.li variants={HISTORY_CHIP} className="shrink-0">
                  <button
                    type="button"
                    onClick={() => questionHistory.clear()}
                    className="inline-flex h-9 items-center rounded-full px-3 text-sm text-muted-foreground transition-colors duration-150 hover:bg-muted hover:text-ink"
                  >
                    Borrar historial
                  </button>
                </m.li>
              </ChipRow>
            </m.div>
          ) : null}
        </AnimatePresence>
      </div>

      <div className={turns.length > 0 ? 'flex flex-col gap-12' : 'hidden'}>
        {turns.map((turn, index) => {
          const isLast = index === turns.length - 1;
          return (
            <article
              key={turn.id}
              ref={isLast ? lastTurnRef : undefined}
              className={`flex scroll-mt-16 flex-col gap-5 ${isLast ? 'min-h-[60dvh]' : ''}`}
            >
              <p className="max-w-[85%] self-end rounded-2xl bg-muted px-4 py-2.5 text-ink">
                {turn.question}
              </p>

              {/* La cápsula aparece de golpe con la pregunta y, al terminar, se encoge y cierra
                  su hueco: la respuesta sube a su lugar en vez de brincar. */}
              <AnimatePresence initial={false}>
                {isLast && working ? (
                  <m.div key="working" className="self-start" exit={{ height: 0, marginTop: -20 }}>
                    <m.div
                      className="inline-flex items-center gap-2.5 rounded-full bg-card py-1 pr-4 pl-1 text-sm text-ink shadow-ring"
                      exit={{ opacity: 0, scale: 0.9, transition: { duration: 0.15 } }}
                    >
                      {/* El indicador de trabajo es también el botón para detenerlo: un anillo que
                      gira alrededor del cuadro de alto. */}
                      <button
                        type="button"
                        onClick={() => void stop()}
                        aria-label="Detener la respuesta"
                        title="Detener"
                        className="group relative grid size-8 shrink-0 place-items-center rounded-full bg-muted text-ink transition-[background-color,transform] duration-150 hover:bg-ink hover:text-primary-foreground active:scale-[0.94]"
                      >
                        <span
                          aria-hidden
                          className="absolute inset-0 animate-spin rounded-full border-2 border-transparent border-t-primary border-r-primary [animation-duration:0.9s] group-hover:opacity-0"
                        />
                        <Square
                          aria-hidden
                          className="stop-pulse size-2.5 fill-current group-hover:[animation:none]"
                        />
                      </button>
                      {/* La etiqueta entra suave cada vez que cambia de etapa. */}
                      <span key={statusLabel} className="enter">
                        {statusLabel}
                      </span>
                    </m.div>
                  </m.div>
                ) : null}
              </AnimatePresence>

              {isLast && working && !turn.surface && variant.skeleton ? <SurfaceSkeleton /> : null}

              {turn.surface && voice.canListen ? (
                <div>
                  {voice.mode === 'listen' && voiceActive && voice.turnId === turn.id ? (
                    <button
                      type="button"
                      onClick={voice.hangUp}
                      className="inline-flex h-9 items-center gap-2 rounded-full bg-primary-soft px-3.5 text-sm font-medium text-primary"
                    >
                      <Square aria-hidden className="size-3.5 fill-current" />
                      Detener explicación
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => voice.listenTo(turn)}
                      disabled={voiceActive}
                      className="inline-flex h-9 items-center gap-2 rounded-full bg-card px-3.5 text-sm font-medium text-ink shadow-ring transition-colors duration-150 hover:bg-muted disabled:opacity-50"
                    >
                      <Volume2 aria-hidden className="size-4" />
                      Escuchar explicación
                    </button>
                  )}
                </div>
              ) : null}

              {turn.surface ? (
                <SurfaceView
                  surface={turn.surface}
                  onAction={onAction}
                  sentReminders={sentReminders}
                  entrance={variant.entrance}
                  disabled={working}
                  charts={chartTools(turn)}
                />
              ) : null}

              {turn.meta?.mode === 'scripted' ? (
                <p className="text-xs text-muted-foreground">
                  {turn.meta.fallback_reason
                    ? 'El modelo no respondió a tiempo, así que contestó el guion de respaldo.'
                    : 'Respuesta en modo guion, sin modelo de lenguaje.'}
                </p>
              ) : null}

              {isLast && error ? (
                <p role="alert" className="text-sm text-overdue-foreground">
                  {error}{' '}
                  <button
                    type="button"
                    onClick={() => ask(turn.question)}
                    className="font-medium underline underline-offset-2"
                  >
                    Reintentar
                  </button>
                </p>
              ) : null}
            </article>
          );
        })}
      </div>

      <AnimatePresence>
        {live.active || live.error ? (
          <VoiceCard
            key="realtime"
            realtime
            mode="call"
            phase={live.phase === 'idle' ? 'paused' : live.phase}
            caption={live.caption}
            seconds={live.seconds}
            error={live.error}
            onHangUp={live.hangUp}
            onInterrupt={() => undefined}
            onResume={() => undefined}
            onFinishSpeaking={() => undefined}
          />
        ) : voice.phase !== 'idle' ? (
          <VoiceCard
            key="voice"
            mode={voice.mode}
            phase={voice.phase}
            caption={voice.caption}
            seconds={voice.seconds}
            error={voice.error}
            onHangUp={voice.hangUp}
            onInterrupt={voice.interrupt}
            onResume={voice.resume}
            onFinishSpeaking={voice.finishSpeaking}
          />
        ) : null}
      </AnimatePresence>

      {request ? (
        <ConfirmReminderDialog
          key={reminderKey(request.payload)}
          request={request}
          onClose={() => setRequest(null)}
          onSent={(reminder) => setSent((current) => [...current, reminder])}
        />
      ) : null}
    </div>
  );
}
