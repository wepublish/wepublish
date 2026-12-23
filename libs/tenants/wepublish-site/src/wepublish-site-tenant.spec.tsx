import { ThemeProvider } from '@mui/material';
import { render } from '@testing-library/react';
import { de } from 'date-fns/locale';

import { WepBlockStyles } from './components/block-styles/wep-block-styles';
import { WepBreakBlock } from './components/break-blocks/wep-break-block';
import { WepBaseTeaserSlots } from './components/teaser-layouts/wep-base-teaser-slots';
import { WepBaseTeaser } from './components/teasers/wep-base-teaser';
import { WepArticle } from './components/wep-article';
import { WepBlockRenderer, WepBlocks } from './components/wep-block-renderer';
import { WepContentWrapper } from './components/wep-content-wrapper';
import { WepFooter } from './components/wep-footer';
import { WepLink } from './components/wep-link';
import { WepNavbar } from './components/wep-navbar';
import { WepPage } from './components/wep-page';
import { WepQuoteBlock } from './components/wep-quote-block';
import { WepTitleBlock } from './components/wep-title-block';
import deOverriden from './locales/deOverriden.json';
import frOverriden from './locales/frOverriden.json';
import { swissTime } from './testing/swiss-time';
import theme from './theme';
import { wepublishSiteTenant } from './wepublish-site-tenant';

const router = vi.hoisted(() => ({ asPath: '/' }));

vi.mock('next/router', () => ({
  useRouter: () => router,
}));

const renderGlobalStyles = (asPath: string) => {
  router.asPath = asPath;
  const { GlobalStyles } = wepublishSiteTenant;

  if (!GlobalStyles) {
    throw new Error('missing global styles');
  }

  return render(
    <ThemeProvider theme={wepublishSiteTenant.createTheme()}>
      <GlobalStyles />
    </ThemeProvider>
  );
};

const globalCss = () =>
  Array.from(document.querySelectorAll('style'))
    .map(style => style.textContent)
    .join('');

describe('wepublishSiteTenant', () => {
  it('identifies the tenant', () => {
    expect(wepublishSiteTenant.id).toBe('wepublish-site');
    expect(wepublishSiteTenant.builder.meta?.siteTitle).toBe('We.Publish');
  });

  it('returns the we.publish site theme', () => {
    expect(wepublishSiteTenant.createTheme()).toBe(theme);
  });

  it('carries the translation overrides and the german date locale', () => {
    expect(wepublishSiteTenant.translations).toEqual({
      lng: 'de',
      overrides: { de: deOverriden, fr: frOverriden },
    });
    expect(wepublishSiteTenant.dateLocale).toBe(de);
  });

  it('passes the same builder components as the app did', () => {
    expect(wepublishSiteTenant.builder).toMatchObject({
      Footer: WepFooter,
      Navbar: WepNavbar,
      ContentWrapper: WepContentWrapper,
      Article: WepArticle,
      Page: WepPage,
      blocks: {
        Blocks: WepBlocks,
        Renderer: WepBlockRenderer,
        BaseTeaser: WepBaseTeaser,
        TeaserSlots: WepBaseTeaserSlots,
        Quote: WepQuoteBlock,
        Break: WepBreakBlock,
        Title: WepTitleBlock,
      },
      elements: { Link: WepLink },
    });
  });

  // People are teaser slots with the People or PeopleList block style
  it('registers no authors block', () => {
    expect(wepublishSiteTenant.builder.blocks).not.toHaveProperty('Authors');
  });

  it('lists the block styles its renderer understands', () => {
    expect(wepublishSiteTenant.blockStyles).toEqual(
      Object.values(WepBlockStyles)
    );
  });

  it('does not inject next specific builder props', () => {
    expect(wepublishSiteTenant.builder).not.toHaveProperty('Head');
    expect(wepublishSiteTenant.builder).not.toHaveProperty('Script');
    expect(wepublishSiteTenant.builder).not.toHaveProperty('thirdParty');
  });

  it('formats dates the we.publish way', () => {
    const date = swissTime('2024-01-05T09:07');

    expect(wepublishSiteTenant.builder.date?.format?.(date)).toBe(
      '05. Januar 2024 um 09:07'
    );
    expect(wepublishSiteTenant.builder.date?.format?.(date, false)).toBe(
      '05. Januar 2024'
    );
  });

  it('formats date ranges the we.publish way', () => {
    expect(
      wepublishSiteTenant.builder.date?.formatRange?.(
        swissTime('2026-10-17T00:00'),
        swissTime('2026-10-19T00:00')
      )
    ).toBe('17.–19. Oktober 2026');
  });

  // The provider hyphenates the whole page, the design only where the text says so
  it('hyphenates no text automatically', () => {
    renderGlobalStyles('/');

    expect(globalCss()).toContain('hyphens:manual');
  });

  // The orange of the home page comes from the hero blocks, not the body.
  it.each(['/', '/a/some-article'])('paints no page gradient on %s', path => {
    renderGlobalStyles(path);

    expect(globalCss()).not.toContain('linear-gradient');
    expect(globalCss()).toContain('--breakpoint-width');
  });

  it('widens the content on large screens', () => {
    renderGlobalStyles('/');

    expect(globalCss()).toContain(
      `@media (min-width:${theme.breakpoints.values.xxxl}px){:root{--breakpoint-width:${theme.layout.wideContentWidth}px`
    );
  });
});
