import { Route as AuthorRoute } from '../routes/author/$slug';

type Head = (ctx: { match: { status: string; context?: object } }) => {
  meta?: Array<{ title?: string }>;
};

const head = AuthorRoute.options.head as Head;

describe('/author/$slug title', () => {
  it("is _app.tsx's default for an author", () => {
    expect(head({ match: { status: 'success' } })).toMatchObject({
      meta: [{ title: 'OnlineReports' }],
    });
  });

  it("is the CMS 404 page's for an unknown author, as on production", () => {
    const context = { apolloClient: { readQuery: vi.fn() } };

    expect(head({ match: { status: 'notFound', context } }).meta ?? []).toEqual(
      []
    );
  });
});
