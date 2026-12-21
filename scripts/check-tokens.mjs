// Falla si aparece un color literal fuera de tokens.css: todo valor visual debe ser un token.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const sourceDir = join(root, 'apps', 'web', 'src');
const allowed = join('apps', 'web', 'src', 'styles', 'tokens.css');
const pattern = /#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(/;

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
}

const offenders = [];
for (const file of walk(sourceDir)) {
  if (!/\.(css|ts|tsx)$/.test(file) || relative(root, file) === allowed) continue;
  readFileSync(file, 'utf8')
    .split('\n')
    .forEach((line, index) => {
      if (pattern.test(line))
        offenders.push(`${relative(root, file).split(sep).join('/')}:${index + 1}`);
    });
}

if (offenders.length > 0) {
  console.error('Colores literales fuera de tokens.css:\n  ' + offenders.join('\n  '));
  process.exit(1);
}
console.log('Tokens: sin colores literales fuera de tokens.css.');
