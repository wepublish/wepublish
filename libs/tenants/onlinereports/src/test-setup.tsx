import { AnchorHTMLAttributes, forwardRef } from 'react';

// The app renders inside a TanStack router; specs do not.
vi.mock('@tanstack/react-router', async importOriginal => ({
  ...(await importOriginal<object>()),
  Link: forwardRef<
    HTMLAnchorElement,
    AnchorHTMLAttributes<HTMLAnchorElement> & { to: string }
  >(function Link({ to, ...props }, ref) {
    return (
      <a
        {...props}
        ref={ref}
        href={to}
      />
    );
  }),
  useNavigate: () => vi.fn(),
  useRouterState: ({ select }: { select: (state: unknown) => unknown }) =>
    select({
      location: { href: '/', pathname: '/' },
      resolvedLocation: { href: '/', pathname: '/' },
    }),
}));
