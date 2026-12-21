'use client';

import { createLocalStore, useLocalStore } from '@/shared/lib/local-store';

const store = createLocalStore<string>({
  key: 'cartera:preguntas',
  max: 6,
  parse: (value) => (typeof value === 'string' && value.trim() ? value : null),
});

/** Preguntas que escribió o dictó quien usa la demo. Viven solo en su navegador. */
export const questionHistory = {
  add(question: string) {
    const text = question.trim();
    if (!text) return;
    store.set([text, ...store.get().filter((item) => item !== text)]);
  },
  clear() {
    store.set([]);
  },
};

export function useQuestionHistory(): readonly string[] {
  return useLocalStore(store);
}
