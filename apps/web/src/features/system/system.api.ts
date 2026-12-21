import { queryOptions } from '@tanstack/react-query';
import { HealthSchema } from '@cartera/contracts';
import { request } from '@/shared/api/http';

/** Un módulo por dominio: fábrica de query keys, objeto `api` y opciones de consulta. */
export const systemKeys = {
  all: ['system'] as const,
  health: () => [...systemKeys.all, 'health'] as const,
};

export const systemApi = {
  getHealth: () => request('/health', HealthSchema),
};

export const healthQueryOptions = () =>
  queryOptions({ queryKey: systemKeys.health(), queryFn: systemApi.getHealth });
