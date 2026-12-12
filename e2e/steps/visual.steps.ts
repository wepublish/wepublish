import { expect, Page } from '@playwright/test';
import { existsSync, readFileSync } from 'node:fs';
import { target } from '../support/env';
import { RecordedPages, screenshotName, urlsFile } from '../support/visual';
import { Given, Then, When } from './fixtures';

// Chromium cannot capture beyond ~16384px; taller pages are clipped to this.
const maxHeight = 15_000;

const settle = async (page: Page, waitMs = 0) => {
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
  const age = await page.evaluate(() => performance.now());

  if (age < waitMs) {
    await page.waitForTimeout(waitMs - age);
  }

  await page.evaluate(
    () =>
      new Promise<void>(resolve => {
        const done = () => {
          observer.disconnect();
          clearTimeout(quiet);
          clearTimeout(deadline);
          resolve();
        };
        const observer = new MutationObserver(() => {
          clearTimeout(quiet);
          quiet = setTimeout(done, 1000);
        });
        let quiet = setTimeout(done, 1000);
        const deadline = setTimeout(done, 10_000);

        observer.observe(document.body, {
          subtree: true,
          childList: true,
          attributes: true,
          characterData: true,
        });
      })
  );
};

const pinRandom = async (page: Page, recorded?: RecordedPages) => {
  if (recorded?.pinRandom) {
    await page.addInitScript(() => {
      Math.random = () => 0;
    });
  }
};

const recordedPages = (): RecordedPages | undefined => {
  const file = urlsFile(target.app);

  return existsSync(file) ?
      (JSON.parse(readFileSync(file, 'utf8')) as RecordedPages)
    : undefined;
};

const matchesScreenshot = async (
  page: Page,
  path: string,
  mask: string[] = []
) => {
  const width = await page.evaluate(() => window.innerWidth);
  const height = await page.evaluate(
    () => document.documentElement.scrollHeight
  );

  await expect
    .soft(page)
    .toHaveScreenshot(screenshotName(target.app, width, path), {
      fullPage: true,
      mask: mask.map(selector => page.locator(selector)),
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
    const recorded = recordedPages();

    if (!recorded) {
      throw new Error(
        `${urlsFile(target.app)} does not exist: record the pages first with "pnpm tsx e2e/visual/discover.ts ${target.app} --environment production".`
      );
    }

    const { pages, mask, waitMs } = recorded;

    await pinRandom(page, recorded);

    $testInfo.setTimeout(pages.length * 60_000);

    for (const { path } of pages) {
      const started = Date.now();

      await page.goto(path);
      await settle(page, waitMs);

      await matchesScreenshot(page, path, mask);

      console.log(`[visual] ${path} ${Date.now() - started}ms`);
    }
  }
);

When('I open the navigation paper on the homepage', async ({ page }) => {
  const recorded = recordedPages();

  await pinRandom(page, recorded);
  await page.goto('/');
  await settle(page, recorded?.waitMs);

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
  await matchesScreenshot(page, '/navigation-paper', recordedPages()?.mask);
});
