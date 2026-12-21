// Empaqueta el API para AWS Lambda: un solo archivo ESM más el script de arranque que usa el
// Lambda Web Adapter. Correr desde la raíz, después de `pnpm install`.
import { build } from 'esbuild';
import { mkdir, rm, writeFile } from 'node:fs/promises';

const out = 'apps/api/.lambda';

await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });

await build({
  entryPoints: ['apps/api/src/lambda.ts'],
  outfile: `${out}/index.mjs`,
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'esm',
  minify: false,
  sourcemap: false,
  // Express y sus dependencias son CommonJS: dentro de un bundle ESM necesitan `require`.
  banner: {
    js: "import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);",
  },
  logLevel: 'info',
});

// Finales de línea LF aunque se construya en Windows: con CRLF la función no arranca.
await writeFile(`${out}/run.sh`, '#!/bin/bash\nexec node index.mjs\n');
console.log(`Paquete listo en ${out}`);
