import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const APPS = join(__dirname, '..', '..', '..', '..', '..', 'apps');

// Where a tenant keeps its routes: Next.js pages or TanStack Start routes.
const ROUTE_DIRS = [
  { dir: join('pages'), stack: 'next' },
  { dir: join('src', 'routes'), stack: 'tanstack' },
] as const;

const tenantsWithLogin = readdirSync(APPS).flatMap(app =>
  ROUTE_DIRS.map(({ dir, stack }) => ({
    app,
    stack,
    dir: join(APPS, app, dir),
  }))
    .filter(({ dir }) => existsSync(join(dir, 'login.tsx')))
    .map(({ app, stack, dir }) => ({ app, stack, dir }))
);

const tanstackTenants = tenantsWithLogin.filter(
  ({ stack }) => stack === 'tanstack'
);

// The links in a newsletter mail: unsubscribe (also `…/unsubscribe/test` in
// test mails, handled by the same page) and the web version of the issue.
const NEWSLETTER_ROUTES = {
  next: ['newsletter/unsubscribe/[token].tsx', 'newsletter/issue/[token].tsx'],
  tanstack: [
    'newsletter/unsubscribe/$token.tsx',
    'newsletter/issue/$token.tsx',
  ],
};

/** The paths `src/start.ts` sends with `no-store`. */
const noStorePatterns = (app: string) =>
  [
    ...readFileSync(join(APPS, app, 'src', 'start.ts'), 'utf-8').matchAll(
      /\[\s*\/(.+?)\/([a-z]*),\s*NO_STORE\s*\]/g
    ),
  ].map(([, source, flags]) => new RegExp(source, flags));

// The link in the confirmation mail of an email change leads to
// /confirm-email. Every reader can change their address in the profile,
// whether or not the medium uses login codes, so a tenant with a login and
// without this route sends its readers to a 404.
describe('tenant routes', () => {
  it('finds the tenants', () => {
    expect(tenantsWithLogin.length).toBeGreaterThan(20);
    expect(tanstackTenants.length).toBeGreaterThan(10);
  });

  it.each(tenantsWithLogin)(
    '$app confirms an email address at /confirm-email',
    ({ dir }) => {
      expect(existsSync(join(dir, 'confirm-email.tsx'))).toBe(true);
    }
  );

  it.each(tenantsWithLogin)(
    '$app answers the links of newsletter mails',
    ({ dir, stack }) => {
      expect(
        NEWSLETTER_ROUTES[stack].filter(route => !existsSync(join(dir, route)))
      ).toEqual([]);
    }
  );

  // The Next tenants get this from `next.config.js` (`next-config.spec.ts`).
  it.each(tanstackTenants)(
    '$app never caches the newsletter pages of a token',
    ({ app }) => {
      const patterns = noStorePatterns(app);
      const noStore = (path: string) =>
        patterns.some(pattern => pattern.test(path));

      expect(noStore('/newsletter/unsubscribe/token')).toBe(true);
      expect(noStore('/newsletter/unsubscribe/test')).toBe(true);
      expect(noStore('/newsletter/issue/token')).toBe(true);
      expect(noStore('/newsletter')).toBe(false);
      expect(noStore('/newsletter/')).toBe(false);
    }
  );
});
