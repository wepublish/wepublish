import { defineConfig, devices } from '@playwright/test';
import { cucumberReporter, defineBddProject } from 'playwright-bdd';
import { blockThirdPartiesArg } from './support/third-party';
import { describeTarget, localDevServers, nextDev } from './support/targets';
import { target } from './support/env';

const isCI = !!process.env.CI;

// One line per run, so every report says what it ran against.
if (!process.env.TEST_WORKER_INDEX) {
  console.log(`E2E target: ${describeTarget(target)}`);
}

export default defineConfig({
  webServer: localDevServers(target).map(({ name, ...server }) => ({
    ...server,
    name,
    cwd: '..',
    reuseExistingServer: true,
    stdout: 'ignore',
    stderr: 'pipe',
  })),
  ...(nextDev() && { timeout: 120_000 }),
  fullyParallel: true,
  forbidOnly: isCI,
  // A retry of the load test would renew another 1500 subscriptions.
  retries: isCI && !process.env.E2E_LOAD_READERS ? 1 : 0,
  outputDir: 'test-results/artifacts',
  // No platform or test title in the path, so one target's baseline compares against another.
  snapshotPathTemplate: `${process.env.E2E_SCREENSHOT_DIR || '__screenshots__'}/{arg}{ext}`,
  // A compare run must never write the compared target into the baseline.
  updateSnapshots: 'none',
  expect: {
    toHaveScreenshot: {
      animations: 'disabled',
      caret: 'hide',
      maxDiffPixelRatio: Number(process.env.E2E_VISUAL_MAX_DIFF ?? 0.01),
    },
  },
  reporter: [
    [isCI ? 'github' : 'list'],
    ['html', { outputFolder: 'playwright-report', open: 'never' }],
    ['json', { outputFile: 'test-results/results.json' }],
    cucumberReporter('html', { outputFile: 'cucumber-report/index.html' }),
  ],
  use: {
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    launchOptions: { args: [blockThirdPartiesArg] },
  },
  // One project per application; pick one with `--project website|editor`.
  // Steps are shared, features are not.
  projects: [
    {
      ...defineBddProject({
        name: 'website',
        features: 'features/website/**/*.feature',
        steps: 'steps/**/*.ts',
      }),
      use: { ...devices['Desktop Chrome'], baseURL: target.websiteUrl },
    },
    {
      ...defineBddProject({
        name: 'editor',
        features: 'features/editor/**/*.feature',
        steps: 'steps/**/*.ts',
      }),
      use: {
        ...devices['Desktop Chrome'],
        // Trailing slash: relative paths resolve under /editor as well as on a host root.
        baseURL: target.editorUrl && `${target.editorUrl}/`,
      },
    },
  ],
});
