import { createVitestConfig } from '../../../vitest.shared';

export default createVitestConfig({
  name: 'editor-app',
  dir: __dirname,
  reactCompiler: true,
});
