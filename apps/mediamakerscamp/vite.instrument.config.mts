import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import tsconfigPaths from 'vite-tsconfig-paths';

const projectRoot = dirname(fileURLToPath(import.meta.url));
const workspaceRoot = join(projectRoot, '../..');

export default defineConfig({
  root: projectRoot,
  plugins: [
    tsconfigPaths({
      root: workspaceRoot,
      projects: [join(workspaceRoot, 'tsconfig.base.json')],
    }),
  ],
  build: {
    ssr: true,
    emptyOutDir: false,
    outDir: join(workspaceRoot, 'dist/apps/mediamakerscamp/.output/server'),
    rollupOptions: {
      input: join(projectRoot, 'src/instrument.server.ts'),
      external: [/^@sentry\//, /^node:/],
      output: { entryFileNames: 'instrument.server.mjs', format: 'esm' },
    },
  },
});
