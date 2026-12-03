import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  applyTenantTranslations,
  mockExternalNavigationLink,
  mockNavigation,
  renderWithProviders,
  resetTranslations,
} from '@wepublish/mocks/website';
import { RouterContext } from 'next/dist/shared/lib/router-context.shared-runtime';
import { useRouter } from 'next/router';
import { PropsWithChildren } from 'react';

import { wepublishSiteTenant } from '../wepublish-site-tenant';
import { WepFooter } from './wep-footer';

// next/link reads the router from a context of Next.js. Giving it the test
// router makes a click on a link navigate (router.push) as in the app.
const WithNextRouter = ({ children }: PropsWithChildren) => (
  <RouterContext.Provider value={useRouter()}>
    {children}
  </RouterContext.Provider>
);

const group = (key: string, name: string, links: [string, string][]) =>
  mockNavigation({
    key,
    name,
    links: links.map(([label, url]) =>
      mockExternalNavigationLink({ label, url })
    ),
  });

const navigations = [
  group('footer-services-de', 'Services', [
    ['We.Start', '/de/start'],
    ['We.Develop', '/de/develop'],
  ]),
  group('footer-network-de', 'Netzwerk', [['Events', '/de/events']]),
  group('footer-contact-de', 'Kontakt', [
    ['Kontakt', '/de/kontakt'],
    ['Impressum', '/de/impressum'],
  ]),
  group('footer-icons-de', 'Icons', [
    ['LinkedIn', 'https://www.linkedin.com/company/wepublish'],
    ['E-Mail', 'mailto:info@wepublish.ch'],
    ['GitHub', 'https://github.com/wepublish'],
    ['Website', 'https://wepublish.ch'],
    ['Mastodon', 'https://mastodon.social/@wepublish'],
  ]),
  group('some-other-navigation', 'Andere', [['Nicht im Footer', '/nein']]),
];

const renderFooter = () =>
  renderWithProviders(
    <WithNextRouter>
      <WepFooter
        data={{ __typename: 'Query', navigations }}
        loading={false}
        slug="footer-services-de"
        categorySlugs={[
          ['footer-network-de', 'footer-missing-de', 'footer-contact-de'],
        ]}
        iconSlug="footer-icons-de"
        wepublishLogo="light"
      />
    </WithNextRouter>,
    { tenant: wepublishSiteTenant, router: { locale: 'de' } }
  );

describe('WepFooter', () => {
  beforeAll(() => applyTenantTranslations(wepublishSiteTenant));
  afterAll(() => resetTranslations());

  it('shows the address of the foundation', () => {
    renderFooter();

    expect(
      screen.getByText(/We\.Publish Foundation/).innerHTML.split('<br>')
    ).toEqual(['We.Publish Foundation', 'Friedensgasse 52', '4056 Basel']);
  });

  it('titles the groups in the grey of meta information', () => {
    renderFooter();

    expect(
      getComputedStyle(screen.getByRole('heading', { name: 'Services' })).color
    ).toBe(wepublishSiteTenant.createTheme().palette.meta.main);
  });

  it('shows one group per navigation, titled with the name of the navigation', () => {
    renderFooter();

    expect(
      screen.getAllByRole('heading').map(heading => heading.textContent)
    ).toEqual(['Services', 'Netzwerk', 'Kontakt']);
  });

  it('links the entries of each group', () => {
    renderFooter();

    const services = screen.getByRole('region', { name: 'Services' });

    expect(
      within(services)
        .getAllByRole('link')
        .map(link => [link.textContent, link.getAttribute('href')])
    ).toEqual([
      ['We.Start', expect.stringMatching(/\/start$/)],
      ['We.Develop', expect.stringMatching(/\/develop$/)],
    ]);
    expect(
      screen.queryByRole('link', { name: 'Nicht im Footer' })
    ).not.toBeInTheDocument();
  });

  it('shows the icon links in the last group', () => {
    renderFooter();

    const contact = screen.getByRole('region', { name: 'Kontakt' });

    expect(
      within(contact).getByRole('link', { name: 'LinkedIn' })
    ).toHaveAttribute('href', 'https://www.linkedin.com/company/wepublish');
    expect(
      within(contact).getByRole('link', { name: 'E-Mail' })
    ).toHaveAttribute('href', 'mailto:info@wepublish.ch');
    expect(
      within(contact).getByRole('link', { name: 'GitHub' })
    ).toHaveAttribute('href', 'https://github.com/wepublish');
  });

  it.each(['LinkedIn', 'E-Mail', 'GitHub', 'Website'])(
    'shows the %s link as an icon',
    name => {
      renderFooter();

      const link = screen.getByRole('link', { name });

      expect(link.querySelector('svg')).toBeInTheDocument();
      expect(link.querySelector('img')).not.toBeInTheDocument();
    }
  );

  it('shows an icon link without a known icon as text', () => {
    renderFooter();

    const link = screen.getByRole('link', { name: 'Mastodon' });

    expect(link).toHaveTextContent('Mastodon');
    expect(link.querySelector('svg')).not.toBeInTheDocument();
    expect(link).toHaveAttribute('href', 'https://mastodon.social/@wepublish');
  });

  it('shows the language switch in the colour of the footer', () => {
    renderFooter();

    expect(screen.getByRole('button', { name: 'DE' })).toHaveClass(
      'MuiButton-tertiary',
      'MuiButton-colorInherit'
    );
  });

  // The footer stays mounted when the language changes (client navigation)
  it('lets the reader switch the language and closes the list', async () => {
    const { router } = renderFooter();

    await userEvent.click(screen.getByRole('button', { name: 'DE' }));
    await userEvent.click(screen.getByRole('link', { name: 'FR' }));

    expect(router.push).toHaveBeenCalledWith(
      '/',
      '/',
      expect.objectContaining({ locale: 'fr' })
    );
    expect(screen.queryByRole('link', { name: 'FR' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'DE' })).toHaveAttribute(
      'aria-expanded',
      'false'
    );
  });
});
