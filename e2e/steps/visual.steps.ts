import { expect } from '@playwright/test';
import { existsSync, readFileSync } from 'node:fs';
import { target } from '../support/env';
import { RecordedPages, screenshotName, urlsFile } from '../support/visual';
import { Given, Then } from './fixtures';

// Chromium cannot capture beyond ~16384px; taller pages are clipped to this.
const maxHeight = 15_000;

Given('a viewport {int}px wide', async ({ page }, width: number) => {
  await page.setViewportSize({ width, height: 900 });
});

Then(
  'every recorded page matches its screenshot',
  async ({ page, $testInfo }) => {
    const file = urlsFile(target.app);

    if (!existsSync(file)) {
      throw new Error(
        `${file} does not exist: record the pages first with "pnpm tsx e2e/visual/discover.ts ${target.app} --environment production".`
      );
    }

    const { pages } = JSON.parse(readFileSync(file, 'utf8')) as RecordedPages;
    const width = await page.evaluate(() => window.innerWidth);

    $testInfo.setTimeout(pages.length * 60_000);

    for (const { path } of pages) {
      const started = Date.now();

      await page.goto(path);
      await page
        .waitForLoadState('networkidle', { timeout: 15_000 })
        .catch(() => undefined);
      await page.evaluate(() => document.fonts.ready);
      await page
        .waitForFunction(
          () =>
            [...document.images]
              .filter(image => {
                const { top, bottom } = image.getBoundingClientRect();

                return bottom > 0 && top < window.innerHeight;
              })
              .every(image => image.complete),
          undefined,
          { timeout: 15_000 }
        )
        .catch(() => undefined);

      const height = await page.evaluate(
        () => document.documentElement.scrollHeight
      );

      await expect
        .soft(page)
        .toHaveScreenshot(screenshotName(target.app, width, path), {
          fullPage: true,
          ...(height > maxHeight && {
            clip: { x: 0, y: 0, width, height: maxHeight },
          }),
          timeout: 30_000,
        });

      console.log(`[visual] ${path} ${width}px ${Date.now() - started}ms`);
    }
  }
);
