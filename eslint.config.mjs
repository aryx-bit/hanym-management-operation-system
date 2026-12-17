import js from '@eslint/js';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/.next/**',
      '**/dist/**',
      '**/coverage/**',
      '**/next-env.d.ts',
      'HANYYM-Vault/**',
      'docs/**',
      'scripts/*.mjs',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.ts', '**/*.tsx'],
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
    },
  },
  {
    files: [
      'packages/domain/**/*.ts',
      'packages/db/**/*.ts',
      'apps/web/src/server/**/*.ts',
    ],
    rules: {
      'no-restricted-globals': [
        'error',
        {
          name: 'parseFloat',
          message: 'Dilarang memakai parseFloat pada jalur finansial HANYYM. Gunakan Rupiah bigint (toRupiah).',
        },
      ],
      'no-restricted-properties': [
        'error',
        {
          object: 'Number',
          property: 'parseFloat',
          message: 'Dilarang memakai Number.parseFloat pada jalur finansial HANYYM.',
        },
        {
          object: 'Math',
          property: 'round',
          message: 'Dilarang memakai Math.round pada jalur finansial HANYYM. Gunakan roundHalfUp(bigint, bigint).',
        },
      ],
    },
  },
);
