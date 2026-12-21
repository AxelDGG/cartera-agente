import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { LAYERS, NODES, PATHS, type VersionSource } from './stack-data';

const root = fileURLToPath(new URL('../../../../../', import.meta.url));

function declared(source: VersionSource): string {
  if (source.manifest === '.nvmrc') return readFileSync(`${root}.nvmrc`, 'utf8').trim();
  const manifest = JSON.parse(readFileSync(`${root}${source.manifest}/package.json`, 'utf8')) as {
    dependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
  };
  const range =
    manifest.dependencies?.[source.dependency] ?? manifest.devDependencies?.[source.dependency];
  if (!range) throw new Error(`${source.manifest} no declara ${source.dependency}`);
  return range.replace(/^[\^~]/, '');
}

describe('panel de stack', () => {
  // Si alguien sube una versión, el panel no debe seguir diciendo la anterior.
  it('cada versión coincide con la que declara su package.json', () => {
    for (const layer of LAYERS) {
      for (const item of layer.items) {
        if (item.source)
          expect(`${item.name} ${item.value}`).toBe(`${item.name} ${declared(item.source)}`);
      }
    }
  });

  it('cada camino empieza en el navegador y numera pasos que existen', () => {
    for (const path of PATHS) {
      expect(path.steps.length).toBeGreaterThan(2);
      expect(NODES[path.steps[0]!.node].lane).toBe('navegador');
    }
  });

  it('solo el camino de la pregunta pasa por el modelo', () => {
    const touchesModel = PATHS.filter((path) =>
      path.steps.some((step) => step.node === 'claude' || step.aside?.node === 'claude'),
    ).map((path) => path.id);
    expect(touchesModel).toEqual(['pregunta']);
  });
});
