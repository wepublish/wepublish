/// <reference types="vitest" />
import { sentryTanstackStart } from '@sentry/tanstackstart-react/vite';
import { tanstackStart } from '@tanstack/react-start/plugin/vite';
import viteReact from '@vitejs/plugin-react';
import { nitro } from 'nitro/vite';
import { readdirSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv, Plugin } from 'vite';
import tsconfigPaths from 'vite-tsconfig-paths';

import {
  EDITOR_RUNTIME_ENV,
  editorOwnReactIcons,
} from '../../libs/utils/website/src/tanstack/vite/editor';
import { ISR_60 } from './src/cache-rules';

const projectRoot = dirname(fileURLToPath(import.meta.url));
const workspaceRoot = join(projectRoot, '../..');
const projectName = basename(projectRoot);

const outputDir = join(workspaceRoot, 'dist/apps', projectName, '.output');

const referrerPolicy = { 'referrer-policy': 'strict-origin-when-cross-origin' };

// Next stamped its window and Referrer-Policy on static files and 308'd their trailing slash; nitro serves them before start.ts.
const publicFiles = readdirSync(join(projectRoot, 'public'));
const publicFileRules = {
  ...Object.fromEntries(
    publicFiles.map(file => [
      `/${file}`,
      { headers: { 'cache-control': ISR_60, ...referrerPolicy } },
    ])
  ),
  ...Object.fromEntries(
    publicFiles.map(file => [
      `/${file}/`,
      { redirect: { to: `/${file}`, status: 308 } },
    ])
  ),
  '/assets/**': { headers: referrerPolicy },
};

const PAGE_CACHE_CJS = /\/libs\/utils\/website\/src\/lib\/page-cache\/[^/]+\.js$/;

// Dev only: the page cache is CommonJS for Next, and Vite's SSR runner would inline it as ESM.
const pageCacheCommonJs = (): Plugin => ({
  name: 'wepublish:page-cache-commonjs',
  apply: 'serve',
  enforce: 'pre',

  load(id) {
    const file = id.split('?')[0];

    if (!PAGE_CACHE_CJS.test(file)) {
      return null;
    }

    return [
      `import { createRequire } from 'node:module';`,
      `const required = createRequire(${JSON.stringify(import.meta.url)})(${JSON.stringify(file)});`,
      `export const { createPageCache, createSharedStore } = required;`,
      `export default required;`,
    ].join('\n');
  },
});

const RUNTIME_ENV = [
  'API_URL',
  'APP_ENVIRONMENT',
  'APP_NAME',
  'APP_RELEASE_ID',
  'SSR_FETCH_TIMEOUT_MS',
  'SENTRY_DSN',
  'WEBSITE_URL',
  ...EDITOR_RUNTIME_ENV,
] as const;

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, projectRoot, '');
  for (const [key, value] of Object.entries(env)) {
    process.env[key] ??= value;
  }

  // Read at runtime from `window.PUBLIC_ENV`, so one build serves every environment.
  const clientDefine = Object.fromEntries(
    RUNTIME_ENV.map(key => [
      `process.env.${key}`,
      `globalThis.PUBLIC_ENV.${key}`,
    ])
  );

  return {
    root: projectRoot,
    cacheDir: join(workspaceRoot, 'node_modules/.vite/kunstbulletin'),

    build: {
      commonjsOptions: {
        include: [/node_modules/, /libs\/utils\/website\/src\/lib\/page-cache\//],
      },
    },

    server: {
      port: 4207,
      fs: { allow: [workspaceRoot] },
    },
    preview: { port: 4207 },

    environments: {
      client: { define: clientDefine },
    },

    resolve: {
      // `.output` has no node_modules for a CJS `require('react')`; see docs §6.16.
      alias: [
        {
          find: 'react-transition-group/cjs/TransitionGroupContext.js',
          replacement: 'react-transition-group/esm/TransitionGroupContext.js',
        },
        {
          find: /^use-sync-external-store\/shim(\/index\.js)?$/,
          replacement: 'react',
        },
      ],
      dedupe: [
        'react',
        'react-dom',
        '@emotion/react',
        '@emotion/styled',
        '@emotion/cache',
        '@mui/material',
        '@mui/styled-engine',
        '@apollo/client',
        'i18next',
        'react-i18next',
      ],
    },

    ssr: {
      resolve: {
        conditions: ['module', 'node', 'development|production'],
        externalConditions: ['node'],
      },
      noExternal: [
        'react-tweet',
        '@mui/x-date-pickers',
        '@emotion/react',
        '@emotion/styled',
        '@emotion/cache',
        '@mui/material',
        '@mui/system',
        '@mui/styled-engine',
      ],
      external: [
        'i18n-iso-countries',
        '@redis/client',
        '@sentry/node',
        '@sentry/profiling-node',
      ],
    },

    plugins: [
      pageCacheCommonJs(),
      editorOwnReactIcons(),

      tsconfigPaths({
        root: workspaceRoot,
        projects: [join(workspaceRoot, 'tsconfig.base.json')],
      }),

      tanstackStart({
        srcDirectory: 'src',
        prerender: {
          enabled: process.env.PRERENDER === '1',
          crawlLinks: false,
          failOnError: false,
          concurrency: 4,
        },
        pages:
          process.env.PRERENDER === '1' ?
            [{ path: '/' }]
          : [],
        sitemap: { enabled: false },
      }),

      viteReact({
        jsxImportSource: '@emotion/react',
        babel: {
          plugins: [
            ['babel-plugin-react-compiler', { target: '19' }],
            '@emotion/babel-plugin',
          ],
        },
      }),

      nitro({
        config: {
          output: { dir: outputDir },
          routeRules: publicFileRules,
          traceDeps: [
            'i18n-iso-countries*',
            '@redis/client*',
            '@sentry/tanstackstart-react*',
            '@sentry/node*',
            '@sentry/profiling-node*',
            '@sentry/server-runtime-injection*',
          ],
        },
      }),

      ...sentryTanstackStart({
        autoInstrumentMiddleware: false,
        telemetry: false,
        ...(process.env.SENTRY_AUTH_TOKEN ?
          {
            org: process.env.SENTRY_ORG,
            project: process.env.SENTRY_PROJECT,
            authToken: process.env.SENTRY_AUTH_TOKEN,
            release: { name: process.env.SENTRY_RELEASE },
          }
        : { sourcemaps: { disable: true } }),
      }),
    ],
  };
});
