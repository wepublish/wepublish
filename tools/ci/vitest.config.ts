import { createVitestConfig } from '../../vitest.shared';

export default createVitestConfig({
  name: 'ci-scripts',
  dir: __dirname,
  environment: 'node',
  react: false,
});
