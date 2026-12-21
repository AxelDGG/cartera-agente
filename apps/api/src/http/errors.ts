import type { ApiError, ErrorCode } from '@cartera/contracts';

/** Error con estado HTTP y código en kebab-case. El mensaje va en español, para la persona. */
export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly errorCode: ErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'HttpError';
  }

  toBody(): ApiError {
    return { error: this.message, errorCode: this.errorCode };
  }
}

export const badParams = (message: string) => new HttpError(400, 'bad-params', message);

/** Traduce cualquier error a la forma única del API. Lo desconocido nunca filtra detalles. */
export function toHttpError(error: unknown): HttpError {
  if (error instanceof HttpError) return error;
  const type = typeof error === 'object' && error !== null && 'type' in error ? error.type : null;
  if (type === 'entity.parse.failed') return badParams('El cuerpo no es JSON válido.');
  if (type === 'entity.too.large') {
    return new HttpError(
      413,
      'payload-too-large',
      'El cuerpo de la solicitud es demasiado grande.',
    );
  }
  return new HttpError(500, 'internal-error', 'Ocurrió un error inesperado.');
}
