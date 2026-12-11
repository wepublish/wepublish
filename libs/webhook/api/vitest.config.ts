import { createVitestConfig } from '../../../vitest.shared';

export default createVitestConfig({
  name: 'webhook-api',
  dir: __dirname,
  environment: 'node',
  react: false,
  nest: true,
});
