import { PageShellFlags, usePageShell } from '@wepublish/website/builder';

export type WebsiteShell = {
  showNavigation: boolean;
  showFooter: boolean;
};

export type WebsiteShellProps = {
  shell?: Partial<WebsiteShell>;
};

export const getWebsiteShell = (
  pageProps: WebsiteShellProps | undefined
): WebsiteShell => ({
  showNavigation: true,
  showFooter: true,
  ...pageProps?.shell,
});

/**
 * Grid rows for a navigation / content / footer shell. Only rows for what is
 * rendered: a fixed three-row template leaves an empty row plus its gap below
 * the footer when a page hides its header.
 */
export const getWebsiteShellRows = ({
  showNavigation,
  showFooter,
}: WebsiteShell): string =>
  [showNavigation && 'min-content', '1fr', showFooter && 'min-content']
    .filter(Boolean)
    .join(' ');

export const getPageShell = (
  page:
    | { hideHeader?: boolean | null; hideFooter?: boolean | null }
    | null
    | undefined
): WebsiteShell => ({
  showNavigation: !page?.hideHeader,
  showFooter: !page?.hideFooter,
});

export const getLiveWebsiteShell = (
  pageProps: WebsiteShellProps | undefined,
  livePage: PageShellFlags | undefined
): WebsiteShell =>
  pageProps?.shell && livePage ?
    getPageShell(livePage)
  : getWebsiteShell(pageProps);

export const useLiveWebsiteShell = (
  pageProps: WebsiteShellProps | undefined
): WebsiteShell => getLiveWebsiteShell(pageProps, usePageShell());
