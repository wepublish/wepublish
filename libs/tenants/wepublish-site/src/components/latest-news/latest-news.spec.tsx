import { screen } from '@testing-library/react';
import { mockImage, renderWithProviders } from '@wepublish/mocks/website';

import { wepublishSiteTenant } from '../../wepublish-site-tenant';
import { NewsCard } from './latest-news';

const renderNewsCard = (props: Partial<Parameters<typeof NewsCard>[0]> = {}) =>
  renderWithProviders(
    <NewsCard
      href="/a/hackathon"
      image={mockImage({ title: 'Bild Hackathon' })}
      title="Hackathon bei der Hauptstadt"
      authors={['A', 'B']}
      date="2026-09-08T10:00:00.000Z"
      {...props}
    />,
    {
      tenant: wepublishSiteTenant,
      builder: { date: { format: () => 'DATUM' } },
    }
  );

const titleFontSize = () =>
  getComputedStyle(
    screen.getByRole('heading', { name: 'Hackathon bei der Hauptstadt' })
  ).fontSize;

// The test viewport is 1024px wide: the md sizes of the design
describe('NewsCard', () => {
  it('shows the authors and the date from the builder below the title', () => {
    renderNewsCard();

    expect(
      screen.getByRole('article', { name: 'Hackathon bei der Hauptstadt' })
    ).toHaveTextContent('A, B, DATUM');
  });

  it('sets the title in the size of H4', () => {
    renderNewsCard();

    expect(titleFontSize()).toBe('20px');
  });

  it('sets the title in the size of H3 when the card is large', () => {
    renderNewsCard({ size: 'large' });

    expect(titleFontSize()).toBe('26px');
  });

  it('links the whole card without underline', () => {
    renderNewsCard();

    const link = screen.getByRole('link', {
      name: /Hackathon bei der Hauptstadt/,
    });

    expect(link).toHaveAttribute('href', '/a/hackathon');
    expect(link).toHaveClass('MuiLink-underlineNone');
  });
});
