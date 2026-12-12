import { renderHook } from '@testing-library/react';
import { wepublishSiteTenant } from '@wepublish/tenant/wepublish-site';
import i18next from 'i18next';

import {
  setDocumentLanguage,
  setUpTranslations,
  syncPageLanguage,
  useDocumentLanguage,
} from './page-language';

const matches = vi.fn((): object[] => []);

vi.mock('@tanstack/react-router', async importOriginal => ({
  ...(await importOriginal<object>()),
  useRouterState: ({ select }: { select: (state: unknown) => unknown }) =>
    select({ matches: matches() }),
}));

describe('page language', () => {
  beforeAll(() =>
    setUpTranslations(wepublishSiteTenant.translations.overrides ?? {})
  );

  it('shows the texts of the site in French on a French page', () => {
    syncPageLanguage(i18next, 'fr');

    expect(i18next.t('article.share')).toBe('Partager');
    expect(i18next.t('eventOverview.title')).toBe('Événements');
  });

  it('shows the texts of the site in German on a German page', () => {
    syncPageLanguage(i18next, 'fr');
    syncPageLanguage(i18next, 'de');

    expect(i18next.t('article.share')).toBe('Teilen');
  });

  it('falls back to German without a language in the address', () => {
    syncPageLanguage(i18next, 'fr');
    syncPageLanguage(i18next, 'default');

    expect(i18next.language).toBe('de');
  });

  it('sets the language of the document to the language of the page', () => {
    setDocumentLanguage(document, 'fr');
    expect(document.documentElement.lang).toBe('fr');

    setDocumentLanguage(document, 'de');
    expect(document.documentElement.lang).toBe('de');

    setDocumentLanguage(document, 'fr');
    setDocumentLanguage(document, 'default');
    expect(document.documentElement.lang).toBe('de');
  });

  describe('document language of a route', () => {
    beforeEach(() => {
      document.documentElement.lang = 'de';
    });

    it('follows a French page that was found', () => {
      matches.mockReturnValue([{ status: 'success' }]);
      renderHook(() => useDocumentLanguage('fr'));

      expect(document.documentElement.lang).toBe('fr');
    });

    it('keeps the language of the server on a French 404', () => {
      matches.mockReturnValue([{ status: 'success' }, { status: 'notFound' }]);
      renderHook(() => useDocumentLanguage('fr'));

      expect(document.documentElement.lang).toBe('de');
    });

    it('keeps the language of the server when the root renders the 404', () => {
      matches.mockReturnValue([{ status: 'success', _notFound: true }]);
      renderHook(() => useDocumentLanguage('fr'));

      expect(document.documentElement.lang).toBe('de');
    });

    it('follows the page again once a 404 is left in the same language', () => {
      matches.mockReturnValue([{ status: 'notFound' }]);
      const { rerender } = renderHook(() => useDocumentLanguage('fr'));

      matches.mockReturnValue([{ status: 'success' }]);
      rerender();

      expect(document.documentElement.lang).toBe('fr');
    });
  });
});
