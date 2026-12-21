import js from '@eslint/js';
import tseslint from 'typescript-eslint';

/**
 * Dirección de dependencias entre capas (ver README):
 *   domain → nada del servicio · data → domain · tools → domain, data
 *   agent → tools · http → todo (única raíz de composición) · config solo se lee en http/server
 */
const layer = (name, forbidden) => ({
  files: [`src/${name}/**/*.ts`],
  ignores: ['src/**/*.test.ts'],
  rules: {
    'no-restricted-imports': [
      'error',
      {
        patterns: forbidden.map((target) => ({
          group: [`**/${target}/**`, `../${target}`, `./${target}`],
          message: `La capa "${name}" no puede importar de "${target}".`,
        })),
      },
    ],
  },
});

export default tseslint.config(
  { ignores: ['dist/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_', ignoreRestSiblings: true },
      ],
    },
  },
  layer('domain', ['data', 'tools', 'agent', 'http', 'config']),
  layer('data', ['tools', 'agent', 'http', 'config']),
  layer('tools', ['agent', 'http', 'config']),
  layer('agent', ['http', 'config']),
  layer('config', ['domain', 'data', 'tools', 'agent', 'http']),
);
