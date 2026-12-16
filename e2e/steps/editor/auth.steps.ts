import { expect } from '@playwright/test';
import { Then } from '../fixtures';

// Editor copy (libs/editor/app/src/lib/locales, en + de + fr).
const emailField = /^e-?mail$/i;
const passwordField = /^(password|passwort|mot de passe)$/i;
const forgotPassword = /^(forgot password|passwort vergessen|mot de passe oublié)\s?\?$/i;

Then('the editor asks for an email and a password', async ({ page, baseURL }) => {
  await expect(page.getByRole('textbox', { name: emailField })).toBeVisible();
  await expect(page.getByLabel(passwordField)).toBeVisible();
  // The website login has no such link; its href also proves the editor router's basename.
  await expect(page.getByRole('link', { name: forgotPassword })).toHaveAttribute(
    'href',
    new URL('login/reset-password', baseURL).pathname
  );
});
