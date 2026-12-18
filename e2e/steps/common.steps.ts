import { expect } from '@playwright/test';
import { Given, Then, When } from './fixtures';

Given('I open the homepage', async ({ page }) => {
  await page.goto('/');
});

Given('I open {string}', async ({ page }, path: string) => {
  await page.goto(path);
});

Then('the page has a title', async ({ page }) => {
  await expect(page).toHaveTitle(/\S/);
});

Then('the page has a meta description', async ({ page }) => {
  await expect(page.locator('meta[name="description"]')).toHaveAttribute(
    'content',
    /\S/
  );
});

// A path like //spende is protocol-relative to request.get(); keep it on the site under test.
const onSite = (path: string, baseURL?: string) =>
  path.startsWith('//') ? `${baseURL?.replace(/\/$/, '')}${path}` : path;

When(
  'I request {string}',
  async ({ request, ctx, baseURL }, path: string) => {
    ctx.response = await request.get(onSite(path, baseURL));
  }
);

Then('the response status is {int}', async ({ ctx }, status: number) => {
  expect(ctx.response, 'no request was made in this scenario').toBeDefined();
  expect(ctx.response.status()).toBe(status);
});

When(
  'I request {string} without following redirects',
  async ({ request, ctx, baseURL }, path: string) => {
    ctx.response = await request.get(onSite(path, baseURL), {
      maxRedirects: 0,
    });
  }
);

// What a browser sends when it opens an address: wepublish-site redirects only those to a language.
When(
  'I request {string} as a page view without following redirects',
  async ({ request, ctx, baseURL }, path: string) => {
    ctx.response = await request.get(onSite(path, baseURL), {
      maxRedirects: 0,
      headers: { accept: 'text/html', 'sec-fetch-dest': 'document' },
    });
  }
);

Then(
  'I am redirected to {string} with status {int}',
  async ({ ctx, baseURL }, destination: string, status: number) => {
    expect(ctx.response, 'no request was made in this scenario').toBeDefined();
    expect(ctx.response.status()).toBe(status);

    const location = new URL(ctx.response.headers()['location'] ?? '', baseURL);
    const expected = new URL(destination, baseURL);

    expect(`${location.pathname}${location.search}`).toBe(
      `${expected.pathname}${expected.search}`
    );
  }
);
