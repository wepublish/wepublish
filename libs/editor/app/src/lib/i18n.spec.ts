import { editorI18n } from '@wepublish/editor/api';

import { i18n as staticI18n, LANGUAGE_STORAGE_KEY } from './i18n';

const importI18n = async () => {
  vi.resetModules();

  return import('./i18n');
};

describe('initI18N', () => {
  beforeEach(() => localStorage.clear());

  test('does not html-escape interpolated values', async () => {
    const { i18n, initI18N } = await importI18n();
    await initI18N();
    await i18n.changeLanguage('en');

    expect(
      i18n.t('seoChecklist.completedBy', {
        name: 'WePublish Admin',
        date: '9/30/2026',
      })
    ).toBe('Checked by WePublish Admin on 9/30/2026');
  });

  test('keeps formatting dates', async () => {
    const { i18n, initI18N } = await importI18n();
    await initI18N();
    await i18n.changeLanguage('en');

    expect(
      i18n.t('changelog.releasedAt', { date: new Date(2026, 8, 30) })
    ).toBe('Released on 30 Sep 2026');
  });

  test('translates through its own instance and leaves the global one alone', async () => {
    const { i18n, initI18N } = await importI18n();
    const { default: i18next } = await import('i18next');
    await initI18N();

    expect(i18n).not.toBe(i18next);
    expect(i18n.isInitialized).toBe(true);
    expect(i18next.isInitialized).toBeFalsy();
  });

  test('is the instance the editor libraries translate with', () => {
    expect(staticI18n).toBe(editorI18n);
  });

  test('remembers the language under its own key, not the one the website uses', async () => {
    const { i18n, initI18N } = await importI18n();
    await initI18N();
    await i18n.changeLanguage('fr');

    expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe('fr');
    expect(localStorage.getItem('i18nextLng')).toBeNull();
  });

  test('takes over the language a user picked before the editor had its own key', async () => {
    localStorage.setItem('i18nextLng', 'fr');
    const { i18n, initI18N } = await importI18n();
    await initI18N();

    expect(i18n.language).toBe('fr');
    expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe('fr');
  });

  test('keeps its own language once it has one', async () => {
    localStorage.setItem(LANGUAGE_STORAGE_KEY, 'de');
    localStorage.setItem('i18nextLng', 'fr');
    const { i18n, initI18N } = await importI18n();
    await initI18N();

    expect(i18n.language).toBe('de');
  });
});
