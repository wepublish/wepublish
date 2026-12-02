import { createVitestConfig } from '../../../vitest.shared';

export default createVitestConfig({
  name: 'event-editor',
  dir: __dirname,
  reactCompiler: true,
});
