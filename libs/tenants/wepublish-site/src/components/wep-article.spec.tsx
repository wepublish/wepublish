import { ThemeProvider } from '@mui/material';
import { render, screen } from '@testing-library/react';
import {
  applyTenantTranslations,
  mockArticle,
  mockArticleRevision,
  mockArticleRevisionAuthor,
  mockAuthor,
  renderWithProviders,
  resetTranslations,
} from '@wepublish/mocks/website';
import {
  BuilderContentWrapperProps,
  WebsiteBuilderProvider,
} from '@wepublish/website/builder';

import { swissTime } from '../testing/swiss-time';
import { wepublishSiteTenant } from '../wepublish-site-tenant';
import { ArticleWrapper, WepArticle } from './wep-article';

vi.mock('@wepublish/content/website', async importOriginal => ({
  ...(await importOriginal<typeof import('@wepublish/content/website')>()),
  ContentUnavailable: () => <p>content unavailable</p>,
}));

const ContentWrapper = ({
  className,
  children,
}: BuilderContentWrapperProps) => <div className={className}>{children}</div>;

const renderArticle = (loading: boolean) =>
  render(
    <ThemeProvider theme={wepublishSiteTenant.createTheme()}>
      <WebsiteBuilderProvider ContentWrapper={ContentWrapper}>
        <WepArticle
          data={undefined}
          loading={loading}
          showPaywall={false}
          hideContent={false}
        />
      </WebsiteBuilderProvider>
    </ThemeProvider>
  );

describe('WepArticle', () => {
  it('tells visitors that an article without a visible version is not available', () => {
    renderArticle(false);

    expect(screen.getByText('content unavailable')).toBeDefined();
  });

  it('takes the content wrapper out of the 12 columns of shared pages', () => {
    const { container } = renderWithProviders(
      <WepArticle
        data={undefined}
        loading
        showPaywall={false}
        hideContent={false}
      />,
      { tenant: wepublishSiteTenant }
    );

    const wrapper = container.querySelector('article') as HTMLElement;

    expect(getComputedStyle(wrapper).gridTemplateColumns).toBe(
      'minmax(0, 1fr)'
    );
  });

  it('does not while the article loads', () => {
    renderArticle(true);

    expect(screen.queryByText('content unavailable')).toBeNull();
  });
});

describe('WepArticle info below the intro', () => {
  beforeAll(() => applyTenantTranslations(wepublishSiteTenant));
  afterAll(() => resetTranslations());

  const article = (authors: ReturnType<typeof mockArticleRevisionAuthor>[]) =>
    mockArticle({
      publishedAt: swissTime('2026-08-14T10:00').toISOString(),
      latest: mockArticleRevision({ blocks: [], authors }),
    });

  const renderWithArticle = (
    authors: ReturnType<typeof mockArticleRevisionAuthor>[]
  ) =>
    renderWithProviders(
      <WepArticle
        data={{ __typename: 'Query', article: article(authors) }}
        loading={false}
        showPaywall={false}
        hideContent={false}
      />,
      { tenant: wepublishSiteTenant }
    );

  it('links the authors to their page and shows the date', () => {
    renderWithArticle([
      mockArticleRevisionAuthor({
        author: mockAuthor({
          name: 'Ramona Sprenger',
          url: '/author/ramona-sprenger',
        }),
      }),
    ]);

    const byline = screen.getByText(/^von/);

    expect(byline).toHaveTextContent('von Ramona Sprenger, 14. August 2026');
    expect(
      screen.getByRole('link', { name: 'Ramona Sprenger' })
    ).toHaveAttribute('href', '/author/ramona-sprenger');
  });

  it('leaves out authors hidden on articles', () => {
    renderWithArticle([
      mockArticleRevisionAuthor({
        author: mockAuthor({ name: 'Versteckt', hideOnArticle: true }),
      }),
    ]);

    expect(screen.queryByText(/Versteckt/)).not.toBeInTheDocument();
    expect(screen.getByText('14. August 2026')).toBeInTheDocument();
  });

  it('lets the reader share the article', () => {
    renderWithArticle([]);

    const share = screen.getByRole('button', { name: 'Teilen' });

    expect(share.querySelector('svg')).toBeInTheDocument();
    expect(share.querySelector('img')).not.toBeInTheDocument();
  });

  it('underlines the links to the authors in the colour of the byline', () => {
    renderWithArticle([
      mockArticleRevisionAuthor({
        author: mockAuthor({
          name: 'Ramona Sprenger',
          url: '/author/ramona-sprenger',
        }),
      }),
    ]);

    const link = screen.getByRole('link', { name: 'Ramona Sprenger' });

    expect(link).toHaveClass('MuiLink-underlineAlways');
    expect(link.closest('p')).toBe(screen.getByText(/^von/));
  });
});

// fullWidthMain's GlobalStyles and a Bildwurf block's <script> are children of the wrapper too.
describe('WepArticle paywall', () => {
  const wrapperRules = (container: HTMLElement) => {
    const classes = [...(container.firstElementChild as HTMLElement).classList];
    const css = [...document.querySelectorAll('style')]
      .map(style => style.textContent ?? '')
      .join('\n');

    return classes
      .flatMap(name =>
        css.split('}').filter(rule => new RegExp(`\\.${name}\\s*>`).test(rule))
      )
      .join(' ');
  };

  const renderWrapper = (fadeout: boolean) =>
    renderWithProviders(
      <ArticleWrapper
        hideContent
        hideContentAfter={4}
        fadeout={fadeout}
      >
        <script type="application/ld+json">{'{}'}</script>
        <div>1</div>
      </ArticleWrapper>,
      { tenant: wepublishSiteTenant }
    );

  it('hides the blocks after the cut, not counting scripts and styles', () => {
    const { container } = renderWrapper(false);

    expect(wrapperRules(container)).toMatch(
      /:nth-child\(n \+ 5 of :not\(script, ?style\)\)[^{]*\{display:none/
    );
  });

  it('fades out the last visible block, not counting scripts and styles', () => {
    const { container } = renderWrapper(true);

    expect(wrapperRules(container)).toMatch(
      /:nth-child\(4 of :not\(script, ?style\)\)/
    );
  });
});
