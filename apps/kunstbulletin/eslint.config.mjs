import nx from '@nx/eslint-plugin';
import tanstackRouter from '@tanstack/eslint-plugin-router';
import eslintPluginSimpleImportSort from 'eslint-plugin-simple-import-sort';
import globals from 'globals';

import baseConfig, { reactCompilerRules } from '../../eslint.config.mjs';

export default [
  ...baseConfig,
  // `flat/react-typescript` registers no plugins, so no React or a11y lint.
  ...nx.configs['flat/react'],
  ...tanstackRouter.configs['flat/recommended'],
  {
    files: ['**/*.ts', '**/*.tsx'],
    rules: {
      // Throws "Unsupported spread element" on the spread route factories.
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
