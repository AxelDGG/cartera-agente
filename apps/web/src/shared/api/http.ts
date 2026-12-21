import type { z } from 'zod';
import { ApiErrorSchema } from '@cartera/contracts';

const API_BASE = '/api/v1';

/** Error del API ya traducido: conserva el estado HTTP y el código en kebab-case. */
export class ApiRequestError extends Error {
  constructor(
    readonly status: number,
    readonly errorCode: string | null,
    message: string,
  ) {
    super(message);
    this.name = 'ApiRequestError';
  }
}

/**
 * `fetch` envuelto: toda respuesta se valida con el esquema de `contracts` en el borde,
 * así un cambio de contrato falla aquí y no dentro de un componente.
 */
export async function request<Schema extends z.ZodType>(
  path: string,
  schema: Schema,
  init?: RequestInit,
): Promise<z.output<Schema>> {
  const response = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: { accept: 'application/json', ...init?.headers },
  });
  const payload: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    const parsed = ApiErrorSchema.safeParse(payload);
    throw new ApiRequestError(
      response.status,
      parsed.success ? parsed.data.errorCode : null,
      parsed.success ? parsed.data.error : 'No pudimos conectar con el servicio.',
    );
  }
  return schema.parse(payload);
}
