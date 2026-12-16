import { render, screen } from '@testing-library/react';

import { WebsiteOrEditor } from './website-or-editor';

const pathname = vi.fn();

vi.mock('@tanstack/react-router', () => ({
  useRouterState: ({ select }: { select: (state: unknown) => unknown }) =>
    select({ location: { pathname: pathname() } }),
}));

const renderAt = (path: string) => {
  pathname.mockReturnValue(path);

  render(
    <WebsiteOrEditor
      website={
        <>
          <nav>tenant navbar</nav>
          <p>page</p>
        </>
      }
    >
      <p>page</p>
    </WebsiteOrEditor>
  );
};

describe('WebsiteOrEditor', () => {
  it('wraps website pages in the tenant shell', () => {
    renderAt('/a/some-article');

    expect(screen.getByText('tenant navbar')).toBeTruthy();
    expect(screen.getByText('page')).toBeTruthy();
  });

  it('renders the editor without the tenant shell', () => {
    renderAt('/editor/articles');

    expect(screen.queryByText('tenant navbar')).toBeNull();
    expect(screen.getByText('page')).toBeTruthy();
  });
});
