import { createVitestConfig } from '../../../vitest.shared';

export default createVitestConfig({
  name: 'engagement-editor',
  dir: __dirname,
  reactCompiler: true,
});
