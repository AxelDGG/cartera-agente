'use client';

import { Mic, PhoneOff, Square, Volume2 } from 'lucide-react';
import { useIsPresent } from 'motion/react';
import * as m from 'motion/react-m';
import { useEffect, useRef } from 'react';
import { ListeningMic, Ripple, SpeakingBars } from '@/shared/ui/animated-icons';
import type { VoiceCaption, VoiceMode, VoicePhase } from './use-voice';

const PHASE_LABELS: Record<VoicePhase, string> = {
  idle: '',
  preparing: 'Preparando la explicación',
  speaking: 'El agente está hablando',
  listening: 'Te escucho',
  thinking: 'Armando la respuesta',
  paused: 'En pausa',
};

function clock(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

const BUTTON =
  'inline-flex h-11 items-center gap-2 rounded-full px-4 text-sm font-medium transition-colors duration-150';

export interface VoiceCardProps {
  readonly mode: VoiceMode;
  readonly phase: VoicePhase;
  readonly caption: VoiceCaption | null;
  readonly seconds: number;
  readonly error: string | null;
  readonly onHangUp: () => void;
  readonly onInterrupt: () => void;
  readonly onResume: () => void;
  readonly onFinishSpeaking: () => void;
  /**
   * Llamada en tiempo real: el proveedor maneja los turnos y se le interrumpe hablando, así que
   * no hay botones de turno.
   */
  readonly realtime?: boolean;
}

/**
 * Tarjeta de voz, fija al pie y no modal: la persona sigue viendo lo que se le explica. El
 * estado va en texto, no solo en el indicador, y los subtítulos son el equivalente para quien
 * no oye. No se anuncian por lector de pantalla mientras suena la voz: se oirían dos a la vez.
 *
 * Quien la monta la envuelve en `AnimatePresence`: entra y sale con el mismo resorte de Motion
 * y no con la clase `.enter`, para que una salida a media entrada parta de donde va y no brinque.
 */
export function VoiceCard(props: VoiceCardProps) {
  const { mode, phase, caption, seconds, error } = props;
  const endRef = useRef<HTMLButtonElement>(null);
  const openerRef = useRef<Element | null>(null);
  // Mientras sale, la tarjeta sigue en pantalla pero ya no recibe foco (Motion la vuelve inerte).
  const present = useIsPresent();

  // El foco llega al botón de terminar y, al cerrar, vuelve a donde estaba. Se devuelve en
  // cuanto empieza la salida: esperar al final dejaría el foco perdido durante la animación.
  useEffect(() => {
    // Solo la primera vez: si el efecto corre de nuevo, el foco ya está en esta tarjeta.
    openerRef.current ??= document.activeElement;
    endRef.current?.focus({ preventScroll: true });
  }, []);
  useEffect(() => {
    if (present) return;
    const opener = openerRef.current;
    if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true });
  }, [present]);

  const inCall = mode === 'call';
  const turnButtons = inCall && !props.realtime;

  return (
    <m.section
      aria-label={inCall ? 'Llamada con el agente' : 'Explicación en voz'}
      className="fixed inset-x-3 bottom-3 z-40 mx-auto flex max-w-xl flex-col gap-3 rounded-3xl bg-popover p-4 shadow-ring md:bottom-6"
      initial={{ opacity: 0, y: 24, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: 24, scale: 0.98 }}
    >
      <div className="flex items-center gap-3">
        <span
          aria-hidden
          className={`relative grid size-10 shrink-0 place-items-center rounded-full ${
            phase === 'listening'
              ? 'bg-primary text-primary-foreground'
              : 'bg-primary-soft text-primary'
          }`}
        >
          {phase === 'listening' ? (
            <>
              <Ripple className="text-primary" />
              <ListeningMic className="size-5" />
            </>
          ) : phase === 'speaking' ? (
            <SpeakingBars className="size-5" />
          ) : (
            <Volume2 className="size-5" />
          )}
        </span>
        <div className="flex min-w-0 flex-col">
          <p className="text-sm font-medium text-ink">
            {inCall ? 'En llamada con el agente' : 'Explicación del agente'}
            {inCall ? (
              <span className="ml-2 font-normal text-muted-foreground tabular-nums">
                {clock(seconds)}
              </span>
            ) : null}
          </p>
          <p role="status" className="text-xs text-muted-foreground">
            {PHASE_LABELS[phase]}
          </p>
        </div>
      </div>

      <p className="min-h-[3.25rem] text-[0.9375rem] leading-snug text-ink" aria-live="off">
        {caption ? (
          <>
            <span className="font-medium">{caption.who === 'agent' ? 'Agente: ' : 'Tú: '}</span>
            {caption.text}
          </>
        ) : phase === 'listening' ? (
          <span className="text-muted-foreground">
            {props.realtime
              ? 'Habla cuando quieras; puedes interrumpirme.'
              : 'Haz tu pregunta en voz alta…'}
          </span>
        ) : null}
      </p>

      {error && inCall ? (
        <p role="alert" className="text-sm text-overdue-foreground">
          {error}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center justify-end gap-2">
        {turnButtons && phase === 'speaking' ? (
          <button
            type="button"
            onClick={props.onInterrupt}
            className={`${BUTTON} bg-muted text-ink hover:bg-border`}
          >
            <Mic aria-hidden className="size-4" />
            Interrumpir y hablar
          </button>
        ) : null}
        {turnButtons && phase === 'listening' ? (
          <button
            type="button"
            onClick={props.onFinishSpeaking}
            className={`${BUTTON} bg-muted text-ink hover:bg-border`}
          >
            <Square aria-hidden className="size-3.5 fill-current" />
            Listo, ya pregunté
          </button>
        ) : null}
        {turnButtons && phase === 'paused' ? (
          <button
            type="button"
            onClick={props.onResume}
            className={`${BUTTON} bg-muted text-ink hover:bg-border`}
          >
            <Mic aria-hidden className="size-4" />
            Hablar
          </button>
        ) : null}
        <button
          ref={endRef}
          type="button"
          onClick={props.onHangUp}
          className={`${BUTTON} bg-ink text-primary-foreground`}
        >
          {inCall ? (
            <PhoneOff aria-hidden className="size-4" />
          ) : (
            <Square aria-hidden className="size-3.5 fill-current" />
          )}
          {inCall ? 'Colgar' : 'Detener'}
        </button>
      </div>
    </m.section>
  );
}
