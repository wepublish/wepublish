import { createTheme, ThemeProvider } from '@mui/material';
import { act, render, screen } from '@testing-library/react';
import { WebsiteBuilderProvider } from '@wepublish/website/builder';
import { ComponentProps } from 'react';

import { TabbedContent } from './tabbed-content';

const router = { location: { pathname: '/', state: { key: 'first' } } };

vi.mock('@tanstack/react-router', () => ({
  useRouterState: ({ select }: { select: (state: unknown) => unknown }) =>
    select(router),
}));

const navigateTo = (pathname: string, key: string) => {
  router.location = { pathname, state: { key } };
};

const blocks = ['Tab A', 'Tab B', 'Tab C', 'Tab D'].map((title, index) => ({
  alignment: { x: index, y: 0 },
  block: { title, blockStyle: null },
})) as unknown as ComponentProps<typeof TabbedContent>['blocks'];

const tabs = (props: Partial<ComponentProps<typeof TabbedContent>>) => (
  <ThemeProvider theme={createTheme()}>
    <WebsiteBuilderProvider blocks={{ Renderer: () => <div /> } as never}>
      <TabbedContent
        blocks={blocks}
        {...props}
      />
    </WebsiteBuilderProvider>
  </ThemeProvider>
);

const renderTabs = (props: Partial<ComponentProps<typeof TabbedContent>>) =>
  render(tabs(props));

const selectedTabName = () =>
  screen
    .getAllByRole('tab')
    .find(tab => tab.getAttribute('aria-selected') === 'true')?.textContent;

describe('TabbedContent randomizeTab', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    navigateTo('/', 'first');
  });

  it('keeps the first tab without randomizeTab', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.6);

    renderTabs({});

    expect(selectedTabName()).toBe('Tab A');
  });

  it('opens a random tab on mount on the homepage', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.6);

    renderTabs({ randomizeTab: true });

    expect(selectedTabName()).toBe('Tab C');
  });

  it('does not randomize outside the homepage', () => {
    navigateTo('/a/some-article', 'article');
    vi.spyOn(Math, 'random').mockReturnValue(0.6);

    renderTabs({ randomizeTab: true });

    expect(selectedTabName()).toBe('Tab A');
  });

  it('re-randomizes when a navigation lands on the homepage', () => {
    const random = vi.spyOn(Math, 'random').mockReturnValue(0.6);

    const { rerender } = renderTabs({ randomizeTab: true });
    expect(selectedTabName()).toBe('Tab C');

    random.mockReturnValue(0.9);

    navigateTo('/a/some-article', 'article');
    act(() => rerender(tabs({ randomizeTab: true })));
    expect(selectedTabName()).toBe('Tab C');

    navigateTo('/', 'home-again');
    act(() => rerender(tabs({ randomizeTab: true })));
    expect(selectedTabName()).toBe('Tab D');
  });
});
