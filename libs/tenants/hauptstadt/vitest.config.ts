import { createVitestConfig } from '../../../vitest.shared';

export default createVitestConfig({
  name: 'tenant-hauptstadt',
  dir: __dirname,
  website: true,
  setupFiles: ['src/test-setup.tsx'],
});
