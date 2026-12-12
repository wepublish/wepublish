import { createTheme, ThemeProvider } from '@mui/material';
import { render, screen } from '@testing-library/react';
import {
  BuilderContentWrapperProps,
  WebsiteBuilderProvider,
} from '@wepublish/website/builder';

import { ArticleWrapper, ReflektArticle } from './reflekt-article';

vi.mock('next/font/local', () => ({
  default: () => ({ className: '', style: { fontFamily: 'serif' } }),
}));

vi.mock('next/font/google', () => ({
  Roboto_Mono: () => ({ className: '', style: { fontFamily: 'monospace' } }),
}));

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
    <ThemeProvider theme={createTheme()}>
      <WebsiteBuilderProvider ContentWrapper={ContentWrapper}>
        <ReflektArticle
          data={undefined}
          loading={loading}
          showPaywall={false}
          hideContent={false}
        />
      </WebsiteBuilderProvider>
    </ThemeProvider>
  );

describe('ReflektArticle', () => {
  it('tells visitors that an article without a visible version is not available', () => {
    renderArticle(false);

    expect(screen.getByText('content unavailable')).toBeDefined();
  });

  it('does not while the article loads', () => {
    renderArticle(true);

    expect(screen.queryByText('content unavailable')).toBeNull();
  });
});

// The paywall hides blocks by position, so anything else a direct child of the
// wrapper can be must not count: scripts (ArticleSEO's JSON-LD and a Bildwurf
// block's script stay in the body on TanStack) and <style> tags (articleGlobalStyles, emotion's inline
// styles when a tenant does not extract them into <head>).
describe('ArticleWrapper paywall', () => {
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
    render(
      <ThemeProvider theme={createTheme()}>
        <WebsiteBuilderProvider ContentWrapper={ContentWrapper}>
          <ArticleWrapper
            hideContent
            hideContentAfter={4}
            fadeout={fadeout}
          >
            <script type="application/ld+json">{'{}'}</script>
            <div>1</div>
          </ArticleWrapper>
        </WebsiteBuilderProvider>
      </ThemeProvider>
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
