'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  VOICE_PHRASES,
  type SpeechAudio,
  type Surface,
  type VoicePhraseId,
} from '@cartera/contracts';
import { narratableBlocks, narrationApi } from './narration.api';
import { useSpeechSupported, voiceOutput } from './speech-output';
import { useDictation } from './use-dictation';

/**
 * Voz del agente, en dos modos sobre las mismas piezas:
 *
 * - `listen`: explica una respuesta y termina.
 * - `call`: explica, escucha la siguiente pregunta, la manda como cualquier otra y explica lo
 *   que el agente arme. Es por turnos: mientras el agente habla no se escucha (con micrófono y
 *   bocina del mismo equipo se oiría a sí mismo), y se le interrumpe con un botón.
 *
 * Lo que se dice llega redactado por el servidor, con las cifras ya resueltas, y con su audio
 * si hay voz de proveedor; si no, lo dice el navegador. Aquí no se compone ninguna frase con
 * datos.
 */
export type VoiceMode = 'listen' | 'call';
export type VoicePhase = 'idle' | 'preparing' | 'speaking' | 'listening' | 'thinking' | 'paused';

export interface VoiceCaption {
  readonly who: 'agent' | 'you';
  readonly text: string;
}

/** Lo mínimo que la voz necesita saber de un turno del agente. */
export interface VoiceTurn {
  readonly id: string;
  readonly surface: Surface | null;
}

export interface VoiceOptions {
  readonly turns: readonly VoiceTurn[];
  /** `true` mientras el agente arma una respuesta. */
  readonly working: boolean;
  readonly ask: (question: string) => void;
  /** El servidor manda el audio ya sintetizado (lo dice `/health`). */
  readonly providerVoice: boolean;
}

/** Topes de una llamada de demostración. Son de experiencia, no de seguridad. */
export const CALL_LIMITS = { maxQuestions: 8, maxSeconds: 180 } as const;

/** Cuánto se espera el audio de una frase fija antes de decirla con la voz del navegador. */
const PHRASE_TIMEOUT_MS = 2500;
/** Audio de las frases fijas ya pedidas en esta visita: el saludo no se descarga dos veces. */
const phraseAudio = new Map<VoicePhraseId, SpeechAudio>();

/** Tiempo de lectura de un subtítulo cuando no hay voz disponible. */
const readingTime = (text: string) => Math.min(9000, Math.max(1800, text.length * 55));
const wait = (ms: number) => new Promise((resolve) => window.setTimeout(resolve, ms));

export function useVoice({ turns, working, ask, providerVoice }: VoiceOptions) {
  const speechSupported = useSpeechSupported();
  const [mode, setMode] = useState<VoiceMode>('listen');
  const [phase, setPhase] = useState<VoicePhase>('idle');
  const [caption, setCaption] = useState<VoiceCaption | null>(null);
  /** Respuesta que se está explicando, para marcar su botón. */
  const [turnId, setTurnId] = useState<string | null>(null);
  const [seconds, setSeconds] = useState(0);

  /** Cambia en cada inicio y cada corte: lo asíncrono de una sesión vieja se descarta. */
  const sessionRef = useRef(0);
  const modeRef = useRef<VoiceMode>('listen');
  const questionsRef = useRef(0);
  /** Pregunta enviada en la llamada: cuántos turnos había y si ya se vio al agente trabajar. */
  const pendingRef = useRef<{ turnsBefore: number; sawWorking: boolean } | null>(null);

  const say = useCallback(
    async (session: number, spoken: string, shown: string, audio?: SpeechAudio) => {
      if (sessionRef.current !== session) return;
      setPhase('speaking');
      setCaption({ who: 'agent', text: shown });
      try {
        await voiceOutput.speak(spoken, audio);
      } catch {
        // Sin voz, la explicación sigue disponible como subtítulo.
        await wait(readingTime(shown));
      }
    },
    [],
  );

  /** Dice una frase fija del contrato, con la voz de proveedor si el servidor la tiene. */
  const sayPhrase = useCallback(
    async (session: number, id: VoicePhraseId) => {
      const text = VOICE_PHRASES[id];
      let audio = phraseAudio.get(id);
      if (!audio && providerVoice) {
        try {
          const phrase = await narrationApi.phrase(id, AbortSignal.timeout(PHRASE_TIMEOUT_MS));
          audio = phrase.segment.audio;
          if (audio) phraseAudio.set(id, audio);
        } catch {
          // Sin audio a tiempo, la frase la dice el navegador.
        }
      }
      await say(session, text, text, audio);
    },
    [providerVoice, say],
  );

  const end = useCallback(() => {
    sessionRef.current += 1;
    pendingRef.current = null;
    voiceOutput.cancel();
    setPhase('idle');
    setCaption(null);
    setTurnId(null);
  }, []);

  const dictation = useDictation({
    onTranscript: (text) => setCaption({ who: 'you', text }),
    onEnd: (text) => {
      if (modeRef.current !== 'call') return;
      const question = text.trim();
      if (!question) {
        setPhase('paused');
        setCaption({ who: 'agent', text: VOICE_PHRASES.not_heard });
        return;
      }
      questionsRef.current += 1;
      pendingRef.current = { turnsBefore: turnsRef.current.length, sawWorking: false };
      setPhase('thinking');
      setCaption({ who: 'you', text: question });
      ask(question);
    },
  });

  const turnsRef = useRef(turns);
  useEffect(() => {
    turnsRef.current = turns;
  });

  const {
    start: startDictation,
    cancel: cancelDictation,
    supported: dictationSupported,
  } = dictation;

  /** Después de hablar: en llamada se escucha; al solo escuchar, se termina. */
  const afterSpeaking = useCallback(
    async (session: number) => {
      if (sessionRef.current !== session) return;
      if (modeRef.current === 'listen') {
        end();
        return;
      }
      if (questionsRef.current >= CALL_LIMITS.maxQuestions) {
        await sayPhrase(session, 'limit_reached');
        if (sessionRef.current === session) end();
        return;
      }
      setCaption(null);
      setPhase('listening');
      startDictation();
    },
    [end, sayPhrase, startDictation],
  );

  const explain = useCallback(
    async (session: number, turn: VoiceTurn) => {
      const blocks = turn.surface ? narratableBlocks(turn.surface) : [];
      if (blocks.length === 0) {
        await sayPhrase(session, 'no_answer');
        return afterSpeaking(session);
      }
      setTurnId(turn.id);
      try {
        const narration = await narrationApi.create({ blocks });
        for (const segment of narration.segments) {
          if (sessionRef.current !== session) return;
          // Se oye la cifra redondeada y se lee la exacta: las dos vienen del servidor.
          await say(session, segment.spoken, segment.caption, segment.audio);
        }
      } catch {
        await sayPhrase(session, 'no_explanation');
      }
      return afterSpeaking(session);
    },
    [afterSpeaking, say, sayPhrase],
  );

  const begin = useCallback(
    (next: VoiceMode) => {
      voiceOutput.cancel();
      // Dentro del clic: deja listo el reproductor para el audio que llegará del servidor.
      if (providerVoice) voiceOutput.prime();
      cancelDictation();
      sessionRef.current += 1;
      modeRef.current = next;
      questionsRef.current = 0;
      pendingRef.current = null;
      setMode(next);
      setSeconds(0);
      setPhase('preparing');
      setCaption(null);
      return sessionRef.current;
    },
    [cancelDictation, providerVoice],
  );

  /** Explica una respuesta en voz alta y termina. */
  const listenTo = useCallback(
    (turn: VoiceTurn) => {
      void explain(begin('listen'), turn);
    },
    [begin, explain],
  );

  /** Inicia una llamada: explica lo último que hay en pantalla o, si no hay nada, saluda. */
  const startCall = useCallback(() => {
    const session = begin('call');
    const last = turnsRef.current.at(-1);
    if (last?.surface) void explain(session, last);
    else void sayPhrase(session, 'greeting').then(() => afterSpeaking(session));
  }, [afterSpeaking, begin, explain, sayPhrase]);

  const hangUp = useCallback(() => {
    cancelDictation();
    end();
  }, [cancelDictation, end]);

  /** Corta lo que el agente está diciendo y pasa a escuchar. */
  const interrupt = useCallback(() => {
    const session = (sessionRef.current += 1);
    voiceOutput.cancel();
    void afterSpeaking(session);
  }, [afterSpeaking]);

  /** Desde la pausa: volver a escuchar. */
  const resume = useCallback(() => {
    setCaption(null);
    setPhase('listening');
    startDictation();
  }, [startDictation]);

  // La pregunta hecha en la llamada terminó de responderse: se explica lo que se armó.
  useEffect(() => {
    const pending = pendingRef.current;
    if (phase !== 'thinking' || !pending) return;
    if (working) {
      pending.sawWorking = true;
      return;
    }
    if (!pending.sawWorking || turns.length <= pending.turnsBefore) return;
    const last = turns.at(-1);
    if (!last) return;
    pendingRef.current = null;
    void explain(sessionRef.current, last);
  }, [phase, working, turns, explain]);

  // Reloj de la llamada y tope de duración.
  const active = phase !== 'idle';
  useEffect(() => {
    if (!active || mode !== 'call') return;
    const timer = window.setInterval(() => {
      setSeconds((value) => {
        if (value + 1 >= CALL_LIMITS.maxSeconds) window.setTimeout(hangUp, 0);
        return value + 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [active, mode, hangUp]);

  // Al salir de la página no queda nada hablando.
  useEffect(() => () => voiceOutput.cancel(), []);

  return {
    /** Hay voz para explicar. */
    canListen: speechSupported || providerVoice,
    /** Además hay dictado: se puede conversar. */
    canCall: (speechSupported || providerVoice) && dictationSupported,
    mode,
    phase,
    caption,
    turnId,
    seconds,
    error: dictation.error,
    listenTo,
    startCall,
    hangUp,
    interrupt,
    resume,
    /** Termina la frase que la persona está diciendo. */
    finishSpeaking: dictation.stop,
  };
}
