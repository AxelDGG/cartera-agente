'use client';

import { useSyncExternalStore } from 'react';

const EMPTY: readonly never[] = [];

export interface LocalStoreOptions<Item> {
  /** Llave de `localStorage`. Lleva versión cuando la forma del dato puede cambiar. */
  readonly key: string;
  readonly max: number;
  /** Valida un elemento leído del almacenamiento. Lo que devuelva `null` se descarta. */
  readonly parse: (value: unknown) => Item | null;
}

export interface LocalStore<Item> {
  get(): readonly Item[];
  /** Devuelve `false` si no se pudo persistir (cuota llena o almacenamiento bloqueado). */
  set(next: readonly Item[]): boolean;
  subscribe(listener: () => void): () => void;
}

/**
 * Lista pequeña guardada en el navegador de quien usa la demo. No hay cuentas, así que nada de
 * esto viaja al servidor. Lo leído se valida siempre: sobrevive a despliegues y puede venir de
 * una versión anterior o de otra pestaña.
 */
export function createLocalStore<Item>(options: LocalStoreOptions<Item>): LocalStore<Item> {
  let cache: readonly Item[] | null = null;
  const listeners = new Set<() => void>();
  let listening = false;

  function get(): readonly Item[] {
    if (cache) return cache;
    try {
      const parsed: unknown = JSON.parse(window.localStorage.getItem(options.key) ?? '[]');
      const items = Array.isArray(parsed)
        ? parsed.flatMap((value) => {
            const item = options.parse(value);
            return item === null ? [] : [item];
          })
        : [];
      cache = items.length > 0 ? items.slice(0, options.max) : EMPTY;
    } catch {
      cache = EMPTY; // almacenamiento bloqueado o dato corrupto: se empieza de cero
    }
    return cache;
  }

  function notify() {
    listeners.forEach((listener) => listener());
  }

  return {
    get,
    set(next) {
      cache = next.length > 0 ? next.slice(0, options.max) : EMPTY;
      let persisted = true;
      try {
        window.localStorage.setItem(options.key, JSON.stringify(cache));
      } catch {
        persisted = false; // sin almacenamiento, vive solo mientras dure la pestaña
      }
      notify();
      return persisted;
    },
    subscribe(listener) {
      listeners.add(listener);
      if (!listening) {
        listening = true;
        // Otra pestaña cambió la lista: se vuelve a leer.
        window.addEventListener('storage', (event) => {
          if (event.key !== null && event.key !== options.key) return;
          cache = null;
          notify();
        });
      }
      return () => listeners.delete(listener);
    },
  };
}

/** En el servidor y durante la hidratación la lista está vacía; el contenido llega después. */
export function useLocalStore<Item>(store: LocalStore<Item>): readonly Item[] {
  return useSyncExternalStore(store.subscribe, store.get, () => EMPTY);
}
