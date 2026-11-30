import { screen } from '@testing-library/react';
import {
  mockCustomTeaser,
  mockImage,
  mockTeaserSlotsBlock,
  renderWithProviders,
} from '@wepublish/mocks/website';
import { FullImageFragment } from '@wepublish/website/api';

import { wepublishSiteTenant } from '../../wepublish-site-tenant';
import { WepBlockStyles } from '../block-styles/wep-block-styles';
import { TeaserCards } from './teaser-cards';

const theme = wepublishSiteTenant.createTheme();

const card = (title: string, label: string, image: FullImageFragment | null) =>
  mockCustomTeaser({
    title,
    preTitle: label,
    lead: null,
    contentUrl: `/${label}`,
    openInNewTab: false,
    image,
  });

const renderCards = (title: string | null = null) =>
  renderWithProviders(
    <TeaserCards
      {...mockTeaserSlotsBlock({
        blockStyle: WepBlockStyles.TeaserCards,
        title,
        teasers: [
          card('Mit Bild', 'We.Start', mockImage({ title: 'Illustration' })),
          card('Ohne Bild', 'We.Share', null),
        ],
      })}
    />,
    { tenant: wepublishSiteTenant }
  );

const contentOf = (title: string) =>
  screen.getByRole('heading', { name: title }).parentElement as HTMLElement;

// The test viewport is 1024px wide: the md sizes of the design
describe('teaser cards', () => {
  it('renders its own cards, not the grid of the teaser slots', () => {
    renderCards();

    expect(document.querySelector('.MuiTypography-teaserSlotsTitle')).toBe(
      null
    );
    expect(
      Array.from(document.querySelectorAll('*')).some(
        element =>
          getComputedStyle(element).gridTemplateColumns === 'repeat(12, 1fr)'
      )
    ).toBe(false);
  });

  it('shows the title of the block as the block header', () => {
    renderCards('Was wir tun');

    expect(
      screen.getByRole('heading', { level: 2, name: 'Was wir tun' })
    ).toBeInTheDocument();
  });

  it('links each card with a secondary button', () => {
    renderCards();

    expect(screen.getByRole('link', { name: 'We.Start' })).toHaveClass(
      'MuiButton-secondary'
    );
    expect(screen.getByRole('link', { name: 'We.Share' })).toHaveClass(
      'MuiButton-secondary'
    );
  });

  it('keeps the text in the second column whether or not the card has an image', () => {
    renderCards();

    expect(getComputedStyle(contentOf('Mit Bild')).gridColumn).toBe('2');
    expect(getComputedStyle(contentOf('Ohne Bild')).gridColumn).toBe('2');
  });

  it('rounds the corners of a card', () => {
    renderCards();

    expect(
      getComputedStyle(contentOf('Ohne Bild').parentElement as HTMLElement)
        .borderRadius
    ).toBe(`${theme.layout.radius.card}px`);
  });
});
