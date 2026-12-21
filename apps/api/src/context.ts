/**
 * Contexto de una petición: para quién y cuándo. Es el primer parámetro de herramientas,
 * repositorio y acciones, y la costura por la que entran varias empresas y autenticación.
 */
export interface RequestContext {
  readonly request_id: string;
  readonly company_id: number;
  readonly now: Date;
  readonly time_zone: string;
  /** "Hoy" en la zona horaria de la empresa, `YYYY-MM-DD`. */
  readonly today: string;
}

export interface Clock {
  now(): Date;
}

export const systemClock: Clock = { now: () => new Date() };

export const DEFAULT_TIME_ZONE = 'America/Mexico_City';
export const DEMO_COMPANY_ID = 1;

const formatters = new Map<string, Intl.DateTimeFormat>();

/** Fecha de calendario de `instant` en `timeZone`. El formato `en-CA` es `YYYY-MM-DD`. */
export function localDate(instant: Date, timeZone: string): string {
  let formatter = formatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    formatters.set(timeZone, formatter);
  }
  return formatter.format(instant);
}

export function createRequestContext(input: {
  request_id: string;
  clock: Clock;
  company_id?: number;
  time_zone?: string;
}): RequestContext {
  const now = input.clock.now();
  const time_zone = input.time_zone ?? DEFAULT_TIME_ZONE;
  return {
    request_id: input.request_id,
    company_id: input.company_id ?? DEMO_COMPANY_ID,
    now,
    time_zone,
    today: localDate(now, time_zone),
  };
}
