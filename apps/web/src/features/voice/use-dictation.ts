'use client';

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';

/**
 * Dictado con el reconocimiento de voz del navegador (Web Speech API). El audio lo transcribe
 * el navegador de la persona, que puede enviarlo a su propio servicio; nuestro servidor nunca
 * lo recibe. Solo el texto, ya revisado por la persona, viaja como cualquier pregunta escrita.
 */

// El DOM de TypeScript no trae estos tipos: se declara lo mínimo que se usa.
interface RecognitionResultList {
  readonly length: number;
  readonly [index: number]: { readonly [index: number]: { readonly transcript: string } };
}
interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: { readonly results: RecognitionResultList }) => void) | null;
  onerror: ((event: { readonly error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
type RecognitionConstructor = new () => Recognition;

function recognitionConstructor(): RecognitionConstructor | null {
  if (typeof window === 'undefined') return null;
  const scope = window as unknown as {
    SpeechRecognition?: RecognitionConstructor;
    webkitSpeechRecognition?: RecognitionConstructor;
  };
  return scope.SpeechRecognition ?? scope.webkitSpeechRecognition ?? null;
}

/** Español de México primero; si el navegador no lo ofrece, variantes más generales. */
const LANGUAGES = ['es-MX', 'es-419', 'es'] as const;

const ERROR_MESSAGES: Record<string, string> = {
  'not-allowed':
    'No hay permiso para usar el micrófono. Actívalo desde el candado de la barra de direcciones.',
  'service-not-allowed': 'Tu navegador no permite el dictado en esta página.',
  'audio-capture': 'No encontramos un micrófono conectado.',
  network: 'El dictado de tu navegador necesita conexión y no respondió.',
  'language-not-supported': 'Tu navegador no ofrece dictado en español.',
  'no-speech': 'No se escuchó nada. Intenta de nuevo.',
};
const GENERIC_ERROR = 'No pudimos usar el dictado. Puedes escribir tu pregunta.';

interface SessionHandlers {
  onTranscript(text: string): void;
  onError(message: string): void;
  onEnd(text: string): void;
  /** La sesión vigente; `null` cuando terminó. */
  track(recognition: Recognition | null): void;
  isCurrent(recognition: Recognition): boolean;
}

/** Una pulsación = una frase: es lo único que se comporta igual en escritorio, Android y Safari. */
function listen(languageIndex: number, handlers: SessionHandlers): void {
  const Constructor = recognitionConstructor();
  if (!Constructor) return;

  const recognition = new Constructor();
  recognition.lang = LANGUAGES[languageIndex] ?? 'es';
  recognition.continuous = false;
  recognition.interimResults = true;
  recognition.maxAlternatives = 1;

  let transcript = '';
  let retryWithNextLanguage = false;

  recognition.onresult = (event) => {
    let text = '';
    for (let index = 0; index < event.results.length; index += 1) {
      text += event.results[index]?.[0]?.transcript ?? '';
    }
    transcript = text.trim();
    handlers.onTranscript(transcript);
  };

  recognition.onerror = (event) => {
    if (event.error === 'language-not-supported' && languageIndex + 1 < LANGUAGES.length) {
      retryWithNextLanguage = true;
      return;
    }
    // `aborted` es nuestro propio corte (enviar, cambiar de pestaña): no es un error que contar.
    if (event.error !== 'aborted') handlers.onError(ERROR_MESSAGES[event.error] ?? GENERIC_ERROR);
  };

  recognition.onend = () => {
    if (!handlers.isCurrent(recognition)) return;
    if (retryWithNextLanguage) {
      listen(languageIndex + 1, handlers);
      return;
    }
    handlers.track(null);
    handlers.onEnd(transcript);
  };

  handlers.track(recognition);
  try {
    recognition.start();
  } catch {
    handlers.track(null);
    handlers.onError(GENERIC_ERROR);
    handlers.onEnd('');
  }
}

export interface DictationOptions {
  /** Lo reconocido hasta ahora en esta pulsación; cambia mientras la persona habla. */
  readonly onTranscript: (text: string) => void;
  /** Dejó de escuchar. `text` es lo último reconocido, vacío si no se oyó nada. */
  readonly onEnd?: (text: string) => void;
}

const noSubscription = () => () => {};

export function useDictation(options: DictationOptions) {
  // Que exista el constructor no garantiza que funcione: los fallos llegan por `error`.
  const supported = useSyncExternalStore(
    noSubscription,
    () => recognitionConstructor() !== null,
    () => false,
  );
  const [listening, setListening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sessionRef = useRef<Recognition | null>(null);

  const callbacks = useRef(options);
  useEffect(() => {
    callbacks.current = options;
  });

  const start = useCallback(() => {
    if (sessionRef.current) return;
    setError(null);
    setListening(true);
    listen(0, {
      onTranscript: (text) => callbacks.current.onTranscript(text),
      onError: setError,
      onEnd: (text) => {
        setListening(false);
        callbacks.current.onEnd?.(text);
      },
      track: (recognition) => {
        sessionRef.current = recognition;
      },
      isCurrent: (recognition) => sessionRef.current === recognition,
    });
  }, []);

  /** Termina la frase y entrega lo reconocido. */
  const stop = useCallback(() => sessionRef.current?.stop(), []);

  /** Corta sin entregar nada más (al enviar, al colgar o al salir de la página). */
  const cancel = useCallback(() => {
    const session = sessionRef.current;
    if (!session) return;
    sessionRef.current = null;
    session.abort();
    setListening(false);
  }, []);

  useEffect(() => {
    const onHidden = () => {
      if (document.hidden) cancel();
    };
    document.addEventListener('visibilitychange', onHidden);
    return () => {
      document.removeEventListener('visibilitychange', onHidden);
      cancel();
    };
  }, [cancel]);

  return { supported, listening, error, start, stop, cancel };
}
