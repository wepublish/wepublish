import { expect, Page } from '@playwright/test';
import { ApiClient, createSession } from '../support/api-client';
import { extractLink } from '../support/inbox';
import { Given, Then, When } from './fixtures';

// Shared website copy (libs/website/translations, de + fr), not tenant copy.
const emailField = /^e-?mail$/i;
const loginWithLink = /Mit Link einloggen|Se connecter avec un lien/i;
const loginWithPassword =
  /Mit Passwort einloggen|Se connecter avec un mot de passe/i;
const passwordField = /^(Passwort|Mot de passe)$/i;
const submitLogin = /^(Einloggen|Se connecter)$/i;

/** Cookie the website keeps its session in (`AuthTokenStorageKey`). */
const sessionCookie = 'auth.token';

Given('a reader {string}', async ({ data }, alias: string) => {
  await data.ensureSystemMail('LOGIN_LINK', 'seed-login-link');
  await data.createUser(alias);
});

Given(
  'a signed-in reader {string}',
  async ({ data, request, context, baseURL }, alias: string) => {
    const reader = await data.createUser(alias);
    const session = await createSession(
      new ApiClient(request),
      reader.email,
      reader.password
    );

    await context.addCookies([
      {
        name: sessionCookie,
        value: encodeURIComponent(JSON.stringify(session)),
        url: baseURL,
        sameSite: 'Strict',
      },
    ]);
  }
);

When(
  '{string} requests a login link on the login page',
  async ({ page, data }, alias: string) => {
    const reader = data.get('reader', alias);

    await page.goto('/login');
    await page.getByRole('textbox', { name: emailField }).fill(reader.email);
    await page.getByRole('button', { name: loginWithLink }).click();
    await expect(
      page.getByRole('alert').filter({ hasText: reader.email })
    ).toBeVisible();
  }
);

When(
  '{string} follows the login link from the email',
  async ({ page, data, inbox }, alias: string) => {
    const reader = data.get('reader', alias);
    const mail = await inbox.waitForMail({ to: reader.email });
    const link = new URL(extractLink(mail, /\/login\?jwt=/));

    // The API builds the link from its WEBSITE_URL; stay on the site under test.
    await page.goto(`${link.pathname}${link.search}`);
  }
);

When(
  '{string} signs in with their password on the login page',
  async ({ page, data }, alias: string) => {
    const reader = data.get('reader', alias);

    await page.goto('/login');
    await page.getByRole('textbox', { name: emailField }).fill(reader.email);
    await page.getByRole('button', { name: loginWithPassword }).click();
    await page.getByLabel(passwordField).fill(reader.password);
    await page.getByRole('button', { name: submitLogin }).click();
  }
);

const seesProfile = async (page: Page, email: string) => {
  await expect(page).toHaveURL(/\/profile/);
  await expect(page.getByRole('textbox', { name: emailField })).toHaveValue(
    email
  );
};

Then(
  '{string} is signed in and sees their profile',
  async ({ page, data }, alias: string) => {
    await seesProfile(page, data.get('reader', alias).email);
  }
);

// Only the website's own server can set an HttpOnly cookie (hauptstadt's
// /api/cookie route), never the browser-side session provider.
Then('the session is kept in an HttpOnly cookie', async ({ context }) => {
  const cookie = (await context.cookies()).find(
    ({ name }) => name === sessionCookie
  );

  expect(cookie, `no ${sessionCookie} cookie`).toBeDefined();
  expect(cookie?.httpOnly).toBe(true);
});

Then(
  '{string} is still signed in after reloading the page',
  async ({ page, data }, alias: string) => {
    await page.reload();
    await seesProfile(page, data.get('reader', alias).email);
  }
);
