import { screen } from '@testing-library/react';
import {
  mockCustomTeaser,
  mockImage,
  mockTeaserSlotsBlock,
  renderWithProviders,
} from '@wepublish/mocks/website';

import { wepublishSiteTenant } from '../../wepublish-site-tenant';
import { WepBlockStyles } from '../block-styles/wep-block-styles';
import { NetworkNews } from './network-news';

const news = (medium: string, title: string) =>
  mockCustomTeaser({
    title,
    preTitle: null,
    lead: '19. April 2025',
    contentUrl: 'https://www.hauptstadt.be/',
    openInNewTab: true,
    image: mockImage({ title: medium, description: null }),
  });

const renderNetworkNews = () =>
  renderWithProviders(
    <NetworkNews
      {...mockTeaserSlotsBlock({
        blockStyle: WepBlockStyles.NetworkNews,
        title: 'Neues aus dem Netzwerk',
        teasers: [
          news('Hauptstadt', 'Launcht Abo Plus'),
          news('Reflekt', 'Braucht Unterstützung'),
        ],
      })}
    />,
    { tenant: wepublishSiteTenant }
  );

// The test viewport is 1024px wide: the md sizes of the design
describe('NetworkNews', () => {
  it('sets the title of a news as small as H5 of the design', () => {
    renderNetworkNews();

    const style = getComputedStyle(
      screen.getByRole('heading', { name: 'Launcht Abo Plus' })
    );

    expect(style.fontSize).toBe('16px');
    expect(style.fontWeight).toBe('600');
    expect(style.fontFamily).toContain('Bricolage Grotesque');
  });

  it('sets the date small in the mono font and grey', () => {
    renderNetworkNews();

    const style = getComputedStyle(screen.getAllByText('19. April 2025')[0]);

    expect(style.fontSize).toBe('14px');
    expect(style.fontFamily).toContain('Space Mono');
    expect(style.color).toBe(
      wepublishSiteTenant.createTheme().palette.meta.main
    );
  });

  it('shows two news next to each other below 1250px', () => {
    renderNetworkNews();

    const list = screen.getByRole('article', {
      name: 'Launcht Abo Plus',
    }).parentElement as HTMLElement;

    expect(getComputedStyle(list).gridTemplateColumns).toBe(
      'repeat(2, minmax(0, 1fr))'
    );
  });

  it('links each news without underline', () => {
    renderNetworkNews();

    expect(screen.getByRole('link', { name: /Launcht Abo Plus/ })).toHaveClass(
      'MuiLink-underlineNone'
    );
  });
});
