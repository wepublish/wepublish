import { createVitestConfig } from '../../vitest.shared';

export default createVitestConfig({
  name: 'collab',
  dir: __dirname,
  environment: 'node',
  react: false,
  nest: true,
});
