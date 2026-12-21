import 'server-only';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Colores primitivos de `styles/tokens.css`, para lo que no puede usar variables CSS: las
 * imágenes que Next genera en el servidor (vista previa del enlace, icono). Se leen del mismo
 * archivo para que sigan siendo la única fuente de color del proyecto.
 */
let cache: Record<string, string> | null = null;

export function designToken(name: string): string {
  cache ??= Object.fromEntries(
    [
      ...readFileSync(join(process.cwd(), 'src/styles/tokens.css'), 'utf8').matchAll(
        /--([a-z0-9-]+):\s*(#[0-9a-f]{3,8})\s*;/gi,
      ),
    ].map((match) => [match[1]!, match[2]!]),
  );
  const value = cache[name];
  if (!value) throw new Error(`El token --${name} no existe o no es un color.`);
  return value;
}
