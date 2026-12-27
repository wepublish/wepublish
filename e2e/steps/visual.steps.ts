import { expect, Page } from '@playwright/test';
import { existsSync, readFileSync } from 'node:fs';
import { target } from '../support/env';
import {
  menuToggle,
  RecordedPages,
  screenshotName,
  stylePath,
  urlsFile,
} from '../support/visual';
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
  // A stylesheet inserted after hydration (an HTML block's embed CSS) loads without a DOM mutation.
  await page
    .waitForFunction(
      () =>
        [
          ...document.querySelectorAll<HTMLLinkElement>(
            'link[rel="stylesheet"]'
          ),
        ].every(
          link =>
            link.sheet || performance.getEntriesByName(link.href).length > 0
        ),
      undefined,
      { timeout: 15_000 }
    )
    .catch(() => undefined);
};

const pinRandom = async (page: Page, recorded?: RecordedPages) => {
  if (recorded?.pinRandom) {
    await page.addInitScript(() => {
      Math.random = () => 0;
    });
  }
};

const seedSessionStorage = async (page: Page, recorded?: RecordedPages) => {
  if (recorded?.sessionStorage) {
    await page.addInitScript(entries => {
      for (const [key, value] of Object.entries(entries)) {
        sessionStorage.setItem(key, value);
      }
    }, recorded.sessionStorage);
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
  { mask = [], style }: Pick<RecordedPages, 'mask' | 'style'> = {}
) => {
  // toHaveScreenshot silently skips stylePath when its non-stalling evaluate finds the frame busy.
  if (style) {
    await page.addStyleTag({ content: style });
  }

  const width = await page.evaluate(() => window.innerWidth);
  const height = await page.evaluate(
    () => document.documentElement.scrollHeight
  );

  await expect
    .soft(page)
    .toHaveScreenshot(screenshotName(target.app, width, path), {
      fullPage: true,
      mask: mask.map(selector => page.locator(selector)),
      stylePath: stylePath(style),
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

    const { pages, waitMs } = recorded;

    await pinRandom(page, recorded);
    await seedSessionStorage(page, recorded);

    $testInfo.setTimeout(pages.length * 60_000);

    for (const { path } of pages) {
      const started = Date.now();

      await page.goto(path);
      await settle(page, waitMs);

      await matchesScreenshot(page, path, recorded);

      console.log(`[visual] ${path} ${Date.now() - started}ms`);
    }
  }
);

When(
  'I open the navigation paper on the homepage',
  async ({ page, $testInfo }) => {
    const recorded = recordedPages();

    // A tall homepage needs over 30s to settle and capture, on top of the urls file's waitMs.
    $testInfo.setTimeout(60_000 + (recorded?.waitMs ?? 0));
    await pinRandom(page, recorded);
    await seedSessionStorage(page, recorded);
    await page.goto('/');
    await settle(page, recorded?.waitMs);

    const toggle = page
      .locator(menuToggle)
      .filter({ visible: true })
      .first();

    if (await toggle.count()) {
      await toggle.click();
      await page.waitForTimeout(500);
    }
  }
);

Then('the navigation paper matches its screenshot', async ({ page }) => {
  await matchesScreenshot(page, '/navigation-paper', recordedPages());
});
