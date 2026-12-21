'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { VoiceAgentMessage } from '@cartera/contracts';
import { narratableBlocks, narrationApi } from './narration.api';
import { classifyUserMessage } from './realtime-messages';
import { CALL_LIMITS, type VoiceCaption, type VoicePhase, type VoiceTurn } from './use-voice';

/**
 * Llamada en tiempo real con un agente de voz (ElevenLabs Agents). El proveedor pone los oídos,
 * la voz y los turnos: se le puede interrumpir hablando. Lo que dice lo decide nuestro servidor,
 * que es el "modelo" del agente, así que las cifras siguen saliendo de los datos.
 *
 * El recorrido de una pregunta:
 * 1. La persona habla. El agente acusa recibo ("Déjame revisar") y su transcripción llega aquí.
 * 2. Se manda como cualquier pregunta: la respuesta se arma en pantalla, con su superficie.
 * 3. Con la superficie lista, se le pide al agente que la explique. Viaja de dónde salió cada
 *    bloque, nunca sus cifras; el servidor vuelve a consultar y redacta.
 */

/** Lo mínimo que se usa de una conversación del SDK. */
interface LiveConversation {
  sendUserMessage(text: string): void;
  endSession(): Promise<void>;
}

export interface RealtimeCallOptions {
  readonly turns: readonly VoiceTurn[];
  readonly working: boolean;
  readonly ask: (question: string) => void;
  /** El proveedor no está disponible (sin minutos, sin red): toca la llamada por turnos. */
  readonly onUnavailable: () => void;
}

const MIC_DENIED =
  'No hay permiso para usar el micrófono. Actívalo desde el candado de la barra de direcciones.';

const request = (message: VoiceAgentMessage) => JSON.stringify(message);

export function useRealtimeCall({ turns, working, ask, onUnavailable }: RealtimeCallOptions) {
  const [connection, setConnection] = useState<'idle' | 'connecting' | 'connected'>('idle');
  const [mode, setMode] = useState<'speaking' | 'listening'>('listening');
  const [pending, setPending] = useState(false);
  const [caption, setCaption] = useState<VoiceCaption | null>(null);
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const conversationRef = useRef<LiveConversation | null>(null);
  /** Cambia en cada inicio y cada corte: lo asíncrono de una llamada vieja se descarta. */
  const sessionRef = useRef(0);
  const questionsRef = useRef(0);
  const farewellRef = useRef(false);
  /** La explicación de lo que ya estaba en pantalla, pendiente para después del saludo. */
  const introRef = useRef<string | null>(null);
  const pendingRef = useRef<{ turnsBefore: number; sawWorking: boolean } | null>(null);
  /** El agente ya habló en esta llamada: un corte después de esto es una llamada que terminó. */
  const heardAgentRef = useRef(false);

  const turnsRef = useRef(turns);
  const askRef = useRef(ask);
  const unavailableRef = useRef(onUnavailable);
  useEffect(() => {
    turnsRef.current = turns;
    askRef.current = ask;
    unavailableRef.current = onUnavailable;
  });

  const reset = useCallback(() => {
    sessionRef.current += 1;
    pendingRef.current = null;
    introRef.current = null;
    farewellRef.current = false;
    setConnection('idle');
    setPending(false);
    setCaption(null);
  }, []);

  const hangUp = useCallback(() => {
    const conversation = conversationRef.current;
    conversationRef.current = null;
    reset();
    void conversation?.endSession().catch(() => undefined);
  }, [reset]);

  const send = useCallback((message: VoiceAgentMessage) => {
    conversationRef.current?.sendUserMessage(request(message));
  }, []);

  const onUserMessage = useCallback(
    (text: string) => {
      const kind = classifyUserMessage(text);
      if (kind === 'ignore') return;
      setCaption({ who: 'you', text });
      if (kind === 'farewell') {
        // El agente contesta la despedida; al terminar de hablar, se cuelga.
        farewellRef.current = true;
        return;
      }
      // Una pregunta a la vez: lo que se diga mientras se arma la respuesta no se manda.
      if (pendingRef.current) return;
      if (questionsRef.current >= CALL_LIMITS.maxQuestions) {
        send({ cartera: 'phrase', id: 'limit_reached' });
        farewellRef.current = true;
        return;
      }
      questionsRef.current += 1;
      pendingRef.current = { turnsBefore: turnsRef.current.length, sawWorking: false };
      setPending(true);
      askRef.current(text);
    },
    [send],
  );

  const start = useCallback(async () => {
    if (conversationRef.current) return;
    const session = ++sessionRef.current;
    questionsRef.current = 0;
    farewellRef.current = false;
    heardAgentRef.current = false;
    setError(null);
    setCaption(null);
    setSeconds(0);
    setMode('listening');
    setConnection('connecting');

    // Si ya hay una respuesta en pantalla, el agente la explica después de saludar.
    const last = turnsRef.current.at(-1);
    const blocks = last?.surface ? narratableBlocks(last.surface) : [];
    introRef.current = blocks.length > 0 ? request({ cartera: 'narrate', blocks }) : null;

    let token: string;
    try {
      ({ token } = await narrationApi.session());
    } catch {
      if (sessionRef.current !== session) return;
      reset();
      unavailableRef.current();
      return;
    }

    try {
      // El SDK (y su cliente de WebRTC) pesa: se descarga solo al iniciar una llamada.
      const { Conversation } = await import('@elevenlabs/client');
      const conversation = await Conversation.startSession({
        conversationToken: token,
        connectionType: 'webrtc',
        onConnect: () => {
          if (sessionRef.current === session) setConnection('connected');
        },
        onDisconnect: (details) => {
          if (sessionRef.current !== session) return;
          conversationRef.current = null;
          reset();
          // El proveedor cortó antes de que el agente dijera nada (sin créditos, agente no
          // disponible): no es una llamada que terminó, es una que no pudo empezar.
          if (details.reason !== 'user' && !heardAgentRef.current) unavailableRef.current();
        },
        onError: () => {
          if (sessionRef.current === session) setError('Se cortó la llamada. Intenta de nuevo.');
        },
        onModeChange: ({ mode: next }) => {
          if (sessionRef.current !== session) return;
          if (next === 'speaking') heardAgentRef.current = true;
          setMode(next);
          if (next !== 'listening') return;
          // Terminó de hablar: tras despedirse se cuelga; tras saludar, explica la pantalla.
          if (farewellRef.current) {
            window.setTimeout(hangUp, 400);
            return;
          }
          const intro = introRef.current;
          if (intro) {
            introRef.current = null;
            conversationRef.current?.sendUserMessage(intro);
          }
        },
        onMessage: ({ source, message }) => {
          if (sessionRef.current !== session) return;
          if (source === 'user') onUserMessage(message);
          else {
            heardAgentRef.current = true;
            setCaption({ who: 'agent', text: message });
          }
        },
      });
      if (sessionRef.current !== session) {
        void conversation.endSession();
        return;
      }
      conversationRef.current = conversation;
    } catch (caught) {
      if (sessionRef.current !== session) return;
      const denied =
        caught instanceof DOMException &&
        (caught.name === 'NotAllowedError' || caught.name === 'SecurityError');
      reset();
      if (denied) setError(MIC_DENIED);
      else unavailableRef.current();
    }
  }, [hangUp, onUserMessage, reset]);

  // La pregunta hecha en la llamada terminó de responderse: el agente explica lo que se armó.
  useEffect(() => {
    const waiting = pendingRef.current;
    if (!pending || !waiting) return;
    if (working) {
      waiting.sawWorking = true;
      return;
    }
    if (!waiting.sawWorking || turns.length <= waiting.turnsBefore) return;
    pendingRef.current = null;
    setPending(false);
    const surface = turns.at(-1)?.surface;
    const blocks = surface ? narratableBlocks(surface) : [];
    send(
      blocks.length > 0 ? { cartera: 'narrate', blocks } : { cartera: 'phrase', id: 'no_answer' },
    );
  }, [pending, working, turns, send]);

  // Reloj y tope de duración: cada minuto de llamada se paga al proveedor.
  const active = connection !== 'idle';
  useEffect(() => {
    if (!active) return;
    const timer = window.setInterval(() => {
      setSeconds((value) => {
        if (value + 1 >= CALL_LIMITS.maxSeconds) window.setTimeout(hangUp, 0);
        return value + 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [active, hangUp]);

  // Al salir de la página no queda ninguna llamada abierta.
  useEffect(
    () => () => {
      void conversationRef.current?.endSession().catch(() => undefined);
    },
    [],
  );

  const phase: VoicePhase =
    connection === 'idle'
      ? 'idle'
      : connection === 'connecting'
        ? 'preparing'
        : mode === 'speaking'
          ? 'speaking'
          : pending
            ? 'thinking'
            : 'listening';

  return { active, phase, caption, seconds, error, start, hangUp };
}
