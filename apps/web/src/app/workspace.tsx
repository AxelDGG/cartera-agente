'use client';

import { ArrowUp, LoaderCircle } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { CHAT_LIMITS, type Reminder, type SurfaceAction } from '@cartera/contracts';
import { useAgentTurn, type Turn } from '@/features/agent/use-agent-turn';
import {
  ConfirmReminderDialog,
  type ReminderRequest,
} from '@/features/reminders/confirm-reminder-dialog';
import { SurfaceView } from '@/features/surface/surface-view';
import { reminderKey } from '@/features/surface/types';

const SUGGESTIONS = [
  '¿Quién me debe más?',
  '¿Qué facturas vencen esta semana?',
  '¿Cómo va mi cobranza contra el mes pasado?',
  'Prepárale un recordatorio a mi mayor deudor',
] as const;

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
  const { status, statusLabel, turns, error, ask } = useAgentTurn();
  const [draft, setDraft] = useState('');
  const [request, setRequest] = useState<ReminderRequest | null>(null);
  const [sent, setSent] = useState<readonly Reminder[]>([]);
  const lastTurnRef = useRef<HTMLElement>(null);
  const working = status === 'working';

  const sentReminders = useMemo(() => new Set(sent.map(reminderKey)), [sent]);

  // Al llegar una pregunta nueva, se lleva a la vista sin mover el foco.
  const turnCount = turns.length;
  useEffect(() => {
    if (turnCount > 0) lastTurnRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }, [turnCount]);

  const onAction = useCallback(
    (action: SurfaceAction) => {
      if (action.type === 'ask') {
        ask(action.prompt);
        return;
      }
      const target = findDraft(turns, action.payload);
      if (target) setRequest({ payload: action.payload, draft: target });
    },
    [ask, turns],
  );

  function submit(event: FormEvent) {
    event.preventDefault();
    if (working) return;
    ask(draft);
    setDraft('');
  }

  return (
    <div className="flex flex-col gap-10">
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
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            maxLength={CHAT_LIMITS.messageMaxChars}
            placeholder="Pregunta lo que quieras sobre tu cobranza…"
            autoComplete="off"
            className="h-10 min-w-0 flex-1 bg-transparent text-base text-ink outline-none placeholder:text-muted-foreground"
          />
          <button
            type="submit"
            disabled={working || !draft.trim()}
            aria-label="Enviar pregunta"
            className="grid size-10 shrink-0 place-items-center rounded-full bg-ink text-primary-foreground transition-transform duration-150 active:scale-[0.97] disabled:opacity-50"
          >
            <ArrowUp aria-hidden className="size-5" />
          </button>
        </form>

        <ul className="-mx-6 flex gap-2 overflow-x-auto px-6 py-1 md:mx-0 md:flex-wrap md:px-0">
          {SUGGESTIONS.map((suggestion) => (
            <li key={suggestion} className="shrink-0">
              <button
                type="button"
                disabled={working}
                onClick={() => ask(suggestion)}
                className="h-10 rounded-full bg-card px-4 text-sm font-medium text-ink shadow-ring transition-colors duration-150 hover:bg-muted disabled:opacity-50"
              >
                {suggestion}
              </button>
            </li>
          ))}
        </ul>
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

              {turn.surface ? (
                <SurfaceView
                  surface={turn.surface}
                  onAction={onAction}
                  sentReminders={sentReminders}
                  disabled={working}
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

              {isLast ? (
                <div role="status" aria-live="polite">
                  {working ? (
                    <span className="inline-flex items-center gap-2 rounded-full bg-card px-3 py-1.5 text-sm text-ink shadow-ring">
                      <LoaderCircle aria-hidden className="size-4 animate-spin" />
                      {statusLabel}
                    </span>
                  ) : turn.surface ? (
                    <span className="sr-only">Respuesta lista: {turn.surface.title}.</span>
                  ) : null}
                </div>
              ) : null}
            </article>
          );
        })}
      </div>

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
