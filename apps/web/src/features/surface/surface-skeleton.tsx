import { Skeleton } from '@/shared/ui/skeleton';

/**
 * Silueta de una respuesta mientras el agente trabaja. Ocupa el lugar de lo que viene, así la
 * respuesta no "cae" sobre un espacio vacío. No promete una forma exacta: es genérica.
 */
export function SurfaceSkeleton() {
  return (
    <div aria-hidden className="enter flex flex-col gap-4">
      <Skeleton className="h-8 w-64 rounded-lg" />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Skeleton className="h-24 rounded-2xl" />
        <Skeleton className="h-24 rounded-2xl" />
        <Skeleton className="h-24 rounded-2xl" />
      </div>
      <Skeleton className="h-[21rem] rounded-2xl" />
    </div>
  );
}
