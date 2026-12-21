'use client';

import { useSyncExternalStore } from 'react';
import type { SpeechAudio } from '@cartera/contracts';

/**
 * Salida de voz. Tiene dos orígenes para el mismo texto, que siempre redacta el servidor:
 *
 * - Audio que el servidor ya mandó sintetizado por una voz de proveedor.
 * - La voz del navegador de la persona (Web Speech API), sin costo: es el respaldo cuando no
 *   hay proveedor, o cuando su audio no se puede reproducir.
 */
export interface SpeechOutput {
  /** Dice el texto. Resuelve `cancelled` si se cortó antes de terminar. */
  speak(text: string, audio?: SpeechAudio): Promise<'ended' | 'cancelled'>;
  cancel(): void;
  /**
   * Se llama dentro del clic que inicia la voz. Algunos navegadores (iOS) solo dejan sonar un
   * audio que se pidió durante un gesto; el de la explicación llega después, tras ir al servidor.
   */
  prime(): void;
}

function engine(): SpeechSynthesis | null {
  return typeof window !== 'undefined' && 'speechSynthesis' in window
    ? window.speechSynthesis
    : null;
}

/** Español de México primero; después las variantes más cercanas. */
const PREFERRED_LANGUAGES = ['es-mx', 'es-us', 'es-419'];
/** Si la voz no arranca en este tiempo, se da por no disponible y quedan los subtítulos. */
const START_TIMEOUT_MS = 4000;

function score(voice: SpeechSynthesisVoice): number {
  const language = voice.lang.replace('_', '-').toLowerCase();
  if (!language.startsWith('es')) return -1;
  const rank = PREFERRED_LANGUAGES.indexOf(language);
  const base = rank === -1 ? 10 : 100 - rank * 20;
  // Las voces neuronales suenan mucho mejor que las clásicas del sistema.
  return base + (/natural|online|neural/i.test(voice.name) ? 15 : 0);
}

/** Las voces cargan de forma asíncrona: la primera consulta puede venir vacía. */
function loadVoices(synthesis: SpeechSynthesis): Promise<SpeechSynthesisVoice[]> {
  const ready = synthesis.getVoices();
  if (ready.length > 0) return Promise.resolve(ready);
  return new Promise((resolve) => {
    const done = () => {
      window.clearTimeout(timer);
      synthesis.removeEventListener('voiceschanged', done);
      resolve(synthesis.getVoices());
    };
    const timer = window.setTimeout(done, 1200);
    synthesis.addEventListener('voiceschanged', done);
  });
}

// Chrome puede soltar una locución sin referencias antes de avisar que terminó.
let current: SpeechSynthesisUtterance | null = null;

const browserSpeech = {
  async speak(text: string): Promise<'ended' | 'cancelled'> {
    const synthesis = engine();
    if (!synthesis) throw new Error('Este navegador no tiene voz.');
    const voices = await loadVoices(synthesis);
    const voice = voices
      .map((item) => ({ item, points: score(item) }))
      .filter((entry) => entry.points >= 0)
      .sort((a, b) => b.points - a.points)[0]?.item;

    return new Promise((resolve, reject) => {
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = voice?.lang ?? 'es-MX';
      if (voice) utterance.voice = voice;
      utterance.rate = 1.03;

      const timer = window.setTimeout(() => {
        synthesis.cancel();
        reject(new Error('La voz del navegador no respondió.'));
      }, START_TIMEOUT_MS);
      const settle = () => {
        window.clearTimeout(timer);
        if (current === utterance) current = null;
      };

      utterance.onstart = () => window.clearTimeout(timer);
      utterance.onend = () => {
        settle();
        resolve('ended');
      };
      utterance.onerror = (event) => {
        settle();
        if (event.error === 'interrupted' || event.error === 'canceled') resolve('cancelled');
        else reject(new Error(event.error));
      };

      current = utterance;
      synthesis.speak(utterance);
    });
  },
  cancel() {
    engine()?.cancel();
  },
};

// --- Audio del servidor ----------------------------------------------------------------------

let player: HTMLAudioElement | null = null;
/** Cómo cortar el audio que está sonando, para que su promesa resuelva `cancelled`. */
let stopPlayback: (() => void) | null = null;

function audioPlayer(): HTMLAudioElement {
  player ??= new Audio();
  return player;
}

/** Un instante de silencio en WAV, para "despertar" el reproductor dentro de un gesto. */
function silence(): string {
  const samples = 400;
  const buffer = new ArrayBuffer(44 + samples);
  const view = new DataView(buffer);
  const text = (offset: number, value: string) =>
    [...value].forEach((char, index) => view.setUint8(offset + index, char.charCodeAt(0)));
  text(0, 'RIFF');
  view.setUint32(4, 36 + samples, true);
  text(8, 'WAVEfmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, 8000, true);
  view.setUint32(28, 8000, true);
  view.setUint16(32, 1, true);
  view.setUint16(34, 8, true);
  text(36, 'data');
  view.setUint32(40, samples, true);
  new Uint8Array(buffer, 44).fill(128); // 128 es el silencio en 8 bits sin signo
  return URL.createObjectURL(new Blob([buffer], { type: 'audio/wav' }));
}

function playAudio(audio: SpeechAudio): Promise<'ended' | 'cancelled'> {
  const element = audioPlayer();
  return new Promise((resolve, reject) => {
    const settle = (finish: () => void) => {
      element.onended = null;
      element.onerror = null;
      stopPlayback = null;
      finish();
    };
    element.onended = () => settle(() => resolve('ended'));
    element.onerror = () => settle(() => reject(new Error('No se pudo reproducir el audio.')));
    stopPlayback = () => {
      element.pause();
      settle(() => resolve('cancelled'));
    };
    element.src = `data:${audio.media_type};base64,${audio.base64}`;
    element.play().catch((error: unknown) => {
      // Un `pause()` nuestro rechaza el `play()` pendiente: eso ya quedó resuelto como corte.
      if (stopPlayback) settle(() => reject(error instanceof Error ? error : new Error('audio')));
    });
  });
}

export const voiceOutput: SpeechOutput = {
  async speak(text, audio) {
    if (audio) {
      try {
        return await playAudio(audio);
      } catch {
        // El audio no sonó (formato, permisos): la misma frase la dice el navegador.
      }
    }
    return browserSpeech.speak(text);
  },
  cancel() {
    stopPlayback?.();
    browserSpeech.cancel();
  },
  prime() {
    const element = audioPlayer();
    if (!element.paused) return;
    const url = silence();
    element.src = url;
    void element
      .play()
      .catch(() => undefined)
      .finally(() => URL.revokeObjectURL(url));
  },
};

const noSubscription = () => () => {};

export function useSpeechSupported(): boolean {
  return useSyncExternalStore(
    noSubscription,
    () => engine() !== null,
    () => false,
  );
}
