import { ThemeProvider } from '@mui/material';
import { render, screen } from '@testing-library/react';
import { ReactElement } from 'react';

import theme from '../theme';
import {
  BlockSection,
  PageLayout,
  PaginationBar,
  responsiveSpace,
} from './layout';
import {
  contentWidth,
  extraColumn,
  fullBleedBackground,
  fullGridBleed,
  pageInlinePadding,
} from './page-columns';

const renderWithTheme = (ui: ReactElement) =>
  render(<ThemeProvider theme={theme}>{ui}</ThemeProvider>);

// The test viewport is 1024px wide: the md sizes of the design
describe('layout', () => {
  describe('PageLayout', () => {
    it('leaves room above the footer and between the parts of the page', () => {
      renderWithTheme(<PageLayout data-testid="page" />);

      const style = getComputedStyle(screen.getByTestId('page'));

      expect(style.display).toBe('grid');
      expect(style.paddingBottom).toBe('96px');
      expect(style.paddingTop).not.toBe('60px');
      expect(style.gap).toBe('120px');
    });

    it('sets the parts closer together when they are sections', () => {
      renderWithTheme(
        <PageLayout
          gap="section"
          data-testid="page"
        />
      );

      const page = screen.getByTestId('page');

      expect(getComputedStyle(page).gap).toBe('60px');
      expect(page).not.toHaveAttribute('gap');
    });

    it('can be an article', () => {
      renderWithTheme(
        <PageLayout
          as="article"
          aria-label="Event"
        />
      );

      expect(
        screen.getByRole('article', { name: 'Event' })
      ).toBeInTheDocument();
    });
  });

  it('sets the title of a section above its content', () => {
    renderWithTheme(
      <BlockSection aria-label="Events">
        <h2>Events</h2>
      </BlockSection>
    );

    const style = getComputedStyle(
      screen.getByRole('region', { name: 'Events' })
    );

    expect(style.display).toBe('grid');
    expect(style.gap).toBe('60px');
  });

  it('puts the pagination on the right', () => {
    renderWithTheme(<PaginationBar data-testid="pagination" />);

    const style = getComputedStyle(screen.getByTestId('pagination'));

    expect(style.display).toBe('flex');
    expect(style.justifyContent).toBe('flex-end');
  });

  describe('responsiveSpace', () => {
    it('sets a spacing of the theme for each breakpoint, the smallest without media query', () => {
      expect(responsiveSpace(theme, 'gap', { xs: 5, md: 15 })).toEqual({
        gap: '40px',
        [theme.breakpoints.up('md')]: { gap: '120px' },
      });
    });

    it('starts at the first breakpoint it has', () => {
      expect(
        responsiveSpace(theme, 'paddingTop', { lg: 12.5, md: 7.5 })
      ).toEqual({
        [theme.breakpoints.up('md')]: { paddingTop: '60px' },
        [theme.breakpoints.up('lg')]: { paddingTop: '100px' },
      });
    });

    it('formats each spacing', () => {
      expect(
        responsiveSpace(
          theme,
          'marginTop',
          { xs: 5 },
          space => `calc(${space} - var(--block-gap))`
        )
      ).toEqual({ marginTop: 'calc(40px - var(--block-gap))' });
    });
  });

  describe('page columns', () => {
    it('reaches to the edge of the navbar', () => {
      expect(pageInlinePadding(theme)).toBe(
        `calc((100% - ${contentWidth(theme)}) / 2 - ${extraColumn(theme, contentWidth(theme), '100%')})`
      );
    });

    it('takes the extra column on either side from lg', () => {
      expect(fullGridBleed(theme)).toEqual({
        [theme.breakpoints.up('lg')]: {
          marginInline: `calc(-1 * ${extraColumn(theme, '100%', '100vw')})`,
        },
      });
    });

    it('paints a colour over the full width of the viewport', () => {
      expect(fullBleedBackground('red')).toEqual({
        backgroundColor: 'red',
        boxShadow: '0 0 0 100vmax red',
        clipPath: 'inset(calc(-1 * 0px) -100vmax 0)',
      });
    });

    it('paints the colour above the element too', () => {
      expect(fullBleedBackground('red', '40px').clipPath).toBe(
        'inset(calc(-1 * 40px) -100vmax 0)'
      );
    });
  });
});
