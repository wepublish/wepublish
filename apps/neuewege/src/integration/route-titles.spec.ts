import { Route as HomeRoute } from '../routes/index';
import { Route as ProfileRoute } from '../routes/profile/index';
import { Route as SignupRoute } from '../routes/signup';

type Head = (ctx: { loaderData?: { notFound?: boolean } }) => {
  meta?: Array<{ title?: string }>;
};

const homeHead = HomeRoute.options.head as Head;

/** Next's `_app.tsx` titled the home page with the site title when no CMS page was there. */
describe('/ title', () => {
  it('falls back to the site title when the CMS has no home page', () => {
    expect(homeHead({ loaderData: { notFound: true } })).toMatchObject({
      meta: [{ title: 'Neue Wege' }],
    });
  });

  it('leaves the title to PageSEO when the home page exists', () => {
    expect(homeHead({ loaderData: { notFound: false } }).meta ?? []).toEqual(
      []
    );
  });
});

/** Production (abos.neuewege.ch) titles these two; master's Next pages never did. */
describe.each([
  ['/signup', SignupRoute, 'Registrieren | Neue Wege'],
  ['/profile', ProfileRoute, 'Profil | Neue Wege'],
])('%s title', (_path, route, title) => {
  it(`is "${title}"`, () => {
    expect((route.options.head as Head)({})).toMatchObject({
      meta: [{ title }],
    });
  });
});
