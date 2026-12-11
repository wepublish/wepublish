import { expect, Page } from '@playwright/test';
import { existsSync, readFileSync } from 'node:fs';
import { target } from '../support/env';
import { RecordedPages, screenshotName, urlsFile } from '../support/visual';
import { Given, Then, When } from './fixtures';

// Chromium cannot capture beyond ~16384px; taller pages are clipped to this.
const maxHeight = 15_000;

const settle = async (page: Page) => {
  await page
    .waitForLoadState('networkidle', { timeout: 15_000 })
    .catch(() => undefined);
  // Lazy images only load near the viewport, and a full-page capture never scrolls.
  await page.evaluate(async limit => {
    const height = Math.min(document.documentElement.scrollHeight, limit);

    for (let y = 0; y < height; y += window.innerHeight) {
      window.scrollTo(0, y);
      await new Promise(resolve => setTimeout(resolve, 50));
    }

    window.scrollTo(0, 0);
  }, maxHeight);
  await page.evaluate(() => document.fonts.ready);
  await page
    .waitForFunction(
      () => [...document.images].every(image => image.complete),
      undefined,
      { timeout: 15_000 }
    )
    .catch(() => undefined);
  await page.waitForTimeout(250);
};

const matchesScreenshot = async (page: Page, path: string) => {
  const width = await page.evaluate(() => window.innerWidth);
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
};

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

    $testInfo.setTimeout(pages.length * 60_000);

    for (const { path } of pages) {
      const started = Date.now();

      await page.goto(path);
      await settle(page);

      await matchesScreenshot(page, path);

      console.log(`[visual] ${path} ${Date.now() - started}ms`);
    }
  }
);

When('I open the navigation paper on the homepage', async ({ page }) => {
  await page.goto('/');
  await settle(page);

  const toggle = page
    .locator('button[aria-label="Menu" i]')
    .filter({ visible: true })
    .first();

  if (await toggle.count()) {
    await toggle.click();
    await page.waitForTimeout(500);
  }
});

Then('the navigation paper matches its screenshot', async ({ page }) => {
  await matchesScreenshot(page, '/navigation-paper');
});
