'use client';

import { useQuery } from '@tanstack/react-query';
import { healthQueryOptions } from './system.api';

/** Dice con qué responde el servicio. Si la consulta falla, no estorba: no se muestra. */
export function ModePill() {
  const { data } = useQuery(healthQueryOptions());
  if (!data) return null;
  return (
    <span className="rounded-full bg-pending px-2 py-0.5 text-xs font-medium text-pending-foreground">
      {data.llm_mode === 'model' ? 'Con modelo' : 'Modo guion'}
    </span>
  );
}
