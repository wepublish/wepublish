import { screen } from '@testing-library/react';
import {
  applyTenantTranslations,
  mockImage,
  renderWithProviders,
  resetTranslations,
} from '@wepublish/mocks/website';

import { wepublishSiteTenant } from '../../wepublish-site-tenant';
import { ArticleRow } from './article-row';

const renderArticleRow = (
  props: Partial<Parameters<typeof ArticleRow>[0]> = {}
) =>
  renderWithProviders(
    <ArticleRow
      href="/a/courant"
      image={mockImage({ title: 'Bild Courant' })}
      title="Bienvenue, Courant"
      lead="Lead von Courant"
      authors={['Ramona Sprenger']}
      date="2026-09-08T10:00:00.000Z"
      {...props}
    />,
    {
      tenant: wepublishSiteTenant,
      builder: { date: { format: () => 'DATUM' } },
    }
  );

const columnsOfLink = () =>
  getComputedStyle(screen.getByRole('link')).gridTemplateColumns;

// The test viewport is 1024px wide: the md sizes of the design
describe('ArticleRow', () => {
  beforeAll(() => applyTenantTranslations(wepublishSiteTenant));
  afterAll(() => resetTranslations());

  it('shows the authors and the date from the builder', () => {
    renderArticleRow();

    expect(
      screen.getByRole('article', { name: 'Bienvenue, Courant' })
    ).toHaveTextContent('von Ramona Sprenger, DATUM');
  });

  it('puts the image left of the text', () => {
    renderArticleRow();

    expect(columnsOfLink()).toBe('minmax(0, 488fr) minmax(0, 752fr)');
    expect(getComputedStyle(screen.getByRole('link')).alignItems).toBe(
      'center'
    );
  });

  it('sets the text over the whole width without an image', () => {
    renderArticleRow({ image: null });

    expect(columnsOfLink()).toBe('minmax(0, 1fr)');
  });

  it('links the row without underline', () => {
    renderArticleRow();

    expect(screen.getByRole('link')).toHaveClass('MuiLink-underlineNone');
  });
});
