import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  applyTenantTranslations,
  DEFAULT_TEST_VIEWPORT_WIDTH,
  mockExternalNavigationLink,
  mockNavigation,
  renderWithProviders,
  resetTranslations,
  setTestViewportWidth,
} from '@wepublish/mocks/website';
import i18next from 'i18next';
import { RouterContext } from 'next/dist/shared/lib/router-context.shared-runtime';
import { useRouter } from 'next/router';
import { PropsWithChildren } from 'react';

import { wepublishSiteTenant } from '../wepublish-site-tenant';
import { WepNavbar } from './wep-navbar';

// next/link reads the router from a context of Next.js. Giving it the test
// router makes a click on a link navigate (router.push) as in the app.
const WithNextRouter = ({ children }: PropsWithChildren) => (
  <RouterContext.Provider value={useRouter()}>
    {children}
  </RouterContext.Provider>
);

const headerNavigation = mockNavigation({
  key: 'main-header-de',
  links: [
    mockExternalNavigationLink({ label: 'We.Start', url: '/de/start' }),
    mockExternalNavigationLink({ label: 'We.Develop', url: '/de/develop' }),
    mockExternalNavigationLink({ label: 'Über uns', url: '/de/ueber-uns' }),
    mockExternalNavigationLink({
      label: 'Demo buchen',
      url: 'mailto:info@wepublish.ch',
    }),
  ],
});

const theme = wepublishSiteTenant.createTheme();

const renderNavbar = (locale = 'de') =>
  renderWithProviders(
    <WithNextRouter>
      <WepNavbar
        data={{ __typename: 'Query', navigations: [headerNavigation] }}
        loading={false}
        slug="main-header-de"
        categorySlugs={[]}
        headerSlug="header-de"
        iconSlug="icons-de"
        hasRunningSubscription={false}
        hasUnpaidInvoices={false}
      />
    </WithNextRouter>,
    { tenant: wepublishSiteTenant, router: { locale } }
  );

describe('WepNavbar', () => {
  beforeAll(() => applyTenantTranslations(wepublishSiteTenant));
  afterAll(() => resetTranslations());

  it('links the logo to the home page', () => {
    renderNavbar();

    expect(
      screen.getByRole('img', { name: 'WePublish Logo' }).closest('a')
    ).toHaveAttribute('href', '/');
  });

  it('draws its icons as svg, the logo is the only image', () => {
    const { container } = renderNavbar();

    expect(
      Array.from(container.querySelectorAll('img')).map(image => image.alt)
    ).toEqual(['WePublish Logo']);
  });

  // The test router leaves out the locale prefix that Next.js adds to the links
  const expectedLinks = [
    ['We.Start', expect.stringMatching(/\/start$/)],
    ['We.Develop', expect.stringMatching(/\/develop$/)],
    ['Über uns', expect.stringMatching(/\/ueber-uns$/)],
    ['Demo buchen', 'mailto:info@wepublish.ch'],
  ];

  const linksInNavbar = () =>
    expectedLinks.map(([name]) => [
      name,
      screen.queryByRole('link', { name })?.getAttribute('href'),
    ]);

  describe('on desktop', () => {
    beforeEach(() => setTestViewportWidth(1440));
    afterEach(() => setTestViewportWidth(DEFAULT_TEST_VIEWPORT_WIDTH));

    it('links every entry of the header navigation, the last one included', () => {
      renderNavbar();

      expect(linksInNavbar()).toEqual(expectedLinks);
    });

    it('shows the call to action as a button', () => {
      renderNavbar();

      expect(screen.getByRole('link', { name: 'Demo buchen' })).toHaveClass(
        'MuiButton-cta'
      );
    });

    it('needs no menu button', () => {
      renderNavbar();

      expect(
        screen.queryByRole('button', { name: i18next.t('navbar.openMenu') })
      ).not.toBeInTheDocument();
    });
  });

  describe('language switch', () => {
    it('is a tertiary button with a chevron', () => {
      renderNavbar('de');

      const button = screen.getByRole('button', { name: 'DE' });

      expect(button).toHaveClass('MuiButton-tertiary');
      expect(button).not.toHaveClass('MuiButton-colorInherit');
      expect(button.querySelector('svg')).toBeInTheDocument();
    });

    it('lays its list on the white page when nothing sets another surface', async () => {
      renderNavbar('de');

      await userEvent.click(screen.getByRole('button', { name: 'DE' }));

      expect(getComputedStyle(screen.getByRole('list')).backgroundColor).toBe(
        theme.palette.common.white
      );
    });
    it('shows the current language and keeps the others closed', () => {
      renderNavbar('fr');

      expect(screen.getByRole('button', { name: 'FR' })).toHaveAttribute(
        'aria-expanded',
        'false'
      );
      expect(
        screen.queryByRole('link', { name: 'DE' })
      ).not.toBeInTheDocument();
    });

    it('opens a list of all languages and marks the current one', async () => {
      renderNavbar('de');

      await userEvent.click(screen.getByRole('button', { name: 'DE' }));

      expect(screen.getByRole('button', { name: 'DE' })).toHaveAttribute(
        'aria-expanded',
        'true'
      );
      expect(screen.getByRole('link', { name: 'DE' })).toHaveAttribute(
        'aria-current',
        'true'
      );
      expect(screen.getByRole('link', { name: 'FR' })).not.toHaveAttribute(
        'aria-current'
      );
    });

    it.each(['de', 'fr'])(
      'takes the reader to the home page in %s and closes the list',
      async language => {
        const { router } = renderNavbar('de');

        await userEvent.click(screen.getByRole('button', { name: 'DE' }));
        await userEvent.click(
          screen.getByRole('link', { name: language.toUpperCase() })
        );

        expect(router.push).toHaveBeenCalledWith(
          '/',
          '/',
          expect.objectContaining({ locale: language })
        );
        expect(
          screen.queryByRole('link', { name: language.toUpperCase() })
        ).not.toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'DE' })).toHaveAttribute(
          'aria-expanded',
          'false'
        );
      }
    );

    it('closes the list with escape', async () => {
      renderNavbar('de');

      await userEvent.click(screen.getByRole('button', { name: 'DE' }));
      await userEvent.keyboard('{Escape}');

      expect(
        screen.queryByRole('link', { name: 'FR' })
      ).not.toBeInTheDocument();
    });
  });

  // The default test screen (1024px) is narrower than the desktop breakpoint
  describe('mobile menu', () => {
    const openMenu = () =>
      screen.getByRole('button', { name: i18next.t('navbar.openMenu') });

    it('starts closed and hides the links', () => {
      renderNavbar();

      expect(openMenu()).toHaveAttribute('aria-expanded', 'false');
      expect(
        screen.queryByRole('link', { name: 'We.Start' })
      ).not.toBeInTheDocument();
    });

    it('shows every entry of the header navigation when open', async () => {
      renderNavbar();

      await userEvent.click(openMenu());

      expect(linksInNavbar()).toEqual(expectedLinks);
    });

    it('shows a menu icon and, once open, a close icon', async () => {
      renderNavbar();

      expect(openMenu()).toHaveClass('MuiButton-tertiary');
      expect(openMenu().querySelector('svg')).toBeInTheDocument();

      await userEvent.click(openMenu());

      const closeMenu = screen.getByRole('button', {
        name: i18next.t('navbar.closeMenu'),
      });
      expect(closeMenu.querySelector('svg')).toBeInTheDocument();
      expect(closeMenu.querySelector('img')).not.toBeInTheDocument();
    });

    it('shows the call to action as a button in the menu', async () => {
      renderNavbar();

      await userEvent.click(openMenu());

      expect(screen.getByRole('link', { name: 'Demo buchen' })).toHaveClass(
        'MuiButton-cta'
      );
    });

    it('puts the language list on the colour of the open menu', async () => {
      renderNavbar();

      await userEvent.click(openMenu());

      const languageSwitch = screen.getByRole('button', { name: 'DE' });
      await userEvent.click(languageSwitch);

      const languageList = document.getElementById(
        languageSwitch.getAttribute('aria-controls') ?? ''
      );
      expect(languageList).toBeInstanceOf(HTMLUListElement);
      expect(getComputedStyle(languageList as Element).backgroundColor).toBe(
        theme.palette.primary.main
      );
    });

    it('opens and closes again', async () => {
      renderNavbar();

      await userEvent.click(openMenu());

      const closeMenu = screen.getByRole('button', {
        name: i18next.t('navbar.closeMenu'),
      });
      expect(closeMenu).toHaveAttribute('aria-expanded', 'true');

      await userEvent.click(closeMenu);

      expect(openMenu()).toHaveAttribute('aria-expanded', 'false');
    });

    it('closes with escape', async () => {
      renderNavbar();

      await userEvent.click(openMenu());
      await userEvent.keyboard('{Escape}');

      expect(openMenu()).toHaveAttribute('aria-expanded', 'false');
    });

    it('closes when a link is chosen', async () => {
      renderNavbar();

      await userEvent.click(openMenu());
      await userEvent.click(screen.getByRole('link', { name: 'We.Develop' }));

      expect(openMenu()).toHaveAttribute('aria-expanded', 'false');
    });

    // The navbar stays mounted when the language changes (client navigation)
    it('closes with the language list when a language is chosen', async () => {
      const { router } = renderNavbar();

      await userEvent.click(openMenu());
      await userEvent.click(screen.getByRole('button', { name: 'DE' }));

      expect(getComputedStyle(document.body).overflow).toBe('hidden');

      await userEvent.click(screen.getByRole('link', { name: 'FR' }));

      expect(router.push).toHaveBeenCalledWith(
        '/',
        '/',
        expect.objectContaining({ locale: 'fr' })
      );
      expect(
        screen.queryByRole('link', { name: 'FR' })
      ).not.toBeInTheDocument();
      expect(
        screen.queryByRole('button', { name: i18next.t('navbar.closeMenu') })
      ).not.toBeInTheDocument();
      expect(openMenu()).toHaveAttribute('aria-expanded', 'false');
      expect(getComputedStyle(document.body).overflow).not.toBe('hidden');
    });
  });
});
