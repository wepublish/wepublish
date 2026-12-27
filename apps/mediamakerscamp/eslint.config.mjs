import nx from '@nx/eslint-plugin';
import tanstackRouter from '@tanstack/eslint-plugin-router';
import eslintPluginSimpleImportSort from 'eslint-plugin-simple-import-sort';
import globals from 'globals';

import baseConfig, { reactCompilerRules } from '../../eslint.config.mjs';

export default [
  ...baseConfig,
  // flat/react, not flat/react-typescript: only it registers react-hooks, jsx-a11y, react and import.
  ...nx.configs['flat/react'],
  ...tanstackRouter.configs['flat/recommended'],
  {
    files: ['**/*.ts', '**/*.tsx'],
    rules: {
      // Throws on the spread route factories (`{...homePageRoute(), component}`).
      '@tanstack/router/create-route-property-order': 'off',
    },
  },
  { plugins: { 'simple-import-sort': eslintPluginSimpleImportSort } },
  { languageOptions: { globals: { ...globals.jest } } },
  {
    files: ['**/*.ts', '**/*.tsx', '**/*.js', '**/*.jsx'],
    rules: {
      'simple-import-sort/imports': 1,
      'simple-import-sort/exports': 1,
    },
  },
  {
    files: ['**/*.ts', '**/*.tsx'],
    rules: reactCompilerRules('error'),
  },
  {
    ignores: [
      '**/routeTree.gen.ts',
      '**/.output/**',
      '**/.nitro/**',
      '**/.tanstack/**',
      '**/dist/**',
    ],
  },
];
