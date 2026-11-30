import { screen } from '@testing-library/react';
import {
  mockCustomTeaser,
  mockTeaserSlotsBlock,
  renderWithProviders,
} from '@wepublish/mocks/website';

import { wepublishSiteTenant } from '../../wepublish-site-tenant';
import { WepBlockStyles } from '../block-styles/wep-block-styles';
import { HeroLinks } from './hero-links';

const theme = wepublishSiteTenant.createTheme();

const heroLink = (title: string, label: string, url: string) =>
  mockCustomTeaser({
    title,
    preTitle: label,
    lead: null,
    contentUrl: url,
    image: null,
  });

const renderHeroLinks = () =>
  renderWithProviders(
    <HeroLinks
      {...mockTeaserSlotsBlock({
        blockStyle: WepBlockStyles.HeroLinks,
        title: null,
        teasers: [
          heroLink('Gründen & Transformieren', 'We.Start', '/we-start'),
          null,
          heroLink('Digitale Infrastruktur', 'We.Develop', '/we-develop'),
        ],
      })}
    />,
    { tenant: wepublishSiteTenant }
  );

const linkOf = (title: string) =>
  screen
    .getByRole('heading', { name: title })
    .closest('article') as HTMLElement;

// The test viewport is 1024px wide: the md sizes of the design
describe('hero links', () => {
  it('shows the title of each link as a heading, skipping empty slots', () => {
    renderHeroLinks();

    expect(
      screen
        .getAllByRole('heading', { level: 2 })
        .map(heading => heading.textContent)
    ).toEqual(['Gründen & Transformieren', 'Digitale Infrastruktur']);
    expect(document.querySelector('.MuiTypography-teaserSlotsTitle')).toBe(
      null
    );
  });

  it('links each page with a tertiary button', () => {
    renderHeroLinks();

    expect(screen.getByRole('link', { name: 'We.Start' })).toHaveClass(
      'MuiButton-tertiary'
    );
    expect(screen.getByRole('link', { name: 'We.Develop' })).toHaveAttribute(
      'href',
      '/we-develop'
    );
  });

  it('separates the links next to each other by a line', () => {
    renderHeroLinks();

    expect(
      getComputedStyle(linkOf('Gründen & Transformieren')).borderLeftWidth
    ).not.toBe(`${theme.layout.borderWidth.thin}px`);
    expect(getComputedStyle(linkOf('Digitale Infrastruktur')).borderLeft).toBe(
      `${theme.layout.borderWidth.thin}px solid ${theme.palette.common.black}`
    );
  });

  it('continues the colour of the hero', () => {
    renderHeroLinks();

    const block = linkOf('Digitale Infrastruktur').parentElement
      ?.parentElement as HTMLElement;

    expect(getComputedStyle(block).backgroundColor).toBe(
      theme.palette.primary.main
    );
  });
});
