import { BuilderRouterContext } from '@wepublish/website/builder';
import { AnchorHTMLAttributes, forwardRef, useContext } from 'react';

// The app renders inside a TanStack router; specs do not.
vi.mock('@tanstack/react-router', async importOriginal => ({
  ...(await importOriginal<object>()),
  // The address the router's locale rewrite gives a path: the default locale is left out.
  Link: forwardRef<
    HTMLAnchorElement,
    AnchorHTMLAttributes<HTMLAnchorElement> & { to: string; preload?: unknown }
  >(function Link({ to, onClick, preload: _preload, ...props }, ref) {
    return (
      <a
        {...props}
        ref={ref}
        href={to.replace(/^\/default(?=\/|$)/, '') || '/'}
        onClick={event => {
          onClick?.(event);
          event.preventDefault();
        }}
      />
    );
  }),
  useNavigate: () => vi.fn(),
  // The page is at the address a spec renders with (`router: { asPath }`).
  useRouterState: ({ select }: { select: (state: object) => unknown }) => {
    const location = {
      pathname: useContext(BuilderRouterContext).asPath.split(/[?#]/)[0],
    };

    return select({ location, resolvedLocation: location });
  },
}));
