import { publish, unpublish } from './publish';
import { fakeContext } from './testing';

const id = 'clx4k2p1c0000qzrmn831i7rn';

const ALL = [
  'CAN_PREVIEW',
  'CAN_GET_ARTICLE',
  'CAN_PUBLISH_ARTICLE',
  'CAN_GET_PAGE',
  'CAN_PUBLISH_PAGE',
];

const LIVE = { id: 'r1', publishedAt: '2026-11-03T08:00:00.000Z' };
const PLANNED = { id: 'r2', publishedAt: '2026-12-20T07:00:00.000Z' };

const content = (overrides = {}) => ({
  id,
  slug: 'budget',
  url: '/a/budget',
  published: null,
  pending: null,
  latest: { id: 'r3', title: 'Budget' },
  ...overrides,
});

const contextOf = (
  overrides = {},
  { kind = 'article', permissions = ALL } = {}
) => {
  const name = kind === 'article' ? 'Article' : 'Page';
  const stored = { [kind]: content(overrides) };

  return fakeContext(
    {
      [`${name}State`]: stored,
      [`Publish${name}`]: { [`publish${name}`]: { id } },
      [`Unpublish${name}`]: { [`unpublish${name}`]: { id } },
    },
    { permissions, mayWrite: true }
  );
};

const changes = (context: ReturnType<typeof contextOf>) =>
  context.asked.filter(({ name }) => /^(Publish|Unpublish)/.test(name));

describe('publish', () => {
  it('puts a draft online at once', async () => {
    const context = contextOf();
    const result = await publish.run({ id: `article:${id}` }, context);

    expect(changes(context)).toEqual([
      {
        name: 'PublishArticle',
        variables: { id, publishedAt: '2026-12-17T12:00:00.000Z' },
      },
    ]);
    expect(result).toEqual({
      id: `article:${id}`,
      title: 'Budget',
      status: 'published',
      published_at: '2026-12-17T13:00+01:00',
      url: 'https://example.ch/a/budget',
      note: expect.stringMatching(/online now/),
    });
  });

  it.each(['now', 'sofort', '2026-12-17 13:00', '2026-12-17 12:58'])(
    'takes %s for at once',
    async at => {
      const context = contextOf();
      const result = await publish.run({ id: `article:${id}`, at }, context);

      expect(changes(context)[0].variables).toEqual({
        id,
        publishedAt: '2026-12-17T12:00:00.000Z',
      });
      expect(result.status).toBe('published');
    }
  );

  it('plans a page for later', async () => {
    const context = contextOf({ url: '/budget' }, { kind: 'page' });
    const result = await publish.run(
      { id: `page:${id}`, at: '2026-12-18 08:00' },
      context
    );

    expect(changes(context)).toEqual([
      {
        name: 'PublishPage',
        variables: { id, publishedAt: '2026-12-18T07:00:00.000Z' },
      },
    ]);
    expect(result).toEqual({
      id: `page:${id}`,
      title: 'Budget',
      status: 'scheduled',
      published_at: '2026-12-18T08:00+01:00',
      url: `https://editor.example.ch/pages/edit/${id}`,
      note: expect.stringMatching(/not online yet.*by itself/i),
    });
  });

  it('keeps the date of what is online already', async () => {
    const context = contextOf({ published: LIVE });
    const result = await publish.run({ id: `article:${id}` }, context);

    expect(changes(context)[0].variables['publishedAt']).toBe(LIVE.publishedAt);
    expect(result).toMatchObject({
      status: 'published',
      published_at: '2026-11-03T09:00+01:00',
      note: expect.stringMatching(/online now.*keeps its date/),
    });
  });

  it('gives what is online a new date if the person wants that', async () => {
    const context = contextOf({ published: LIVE });
    await publish.run({ id: `article:${id}`, at: 'now' }, context);

    expect(changes(context)[0].variables['publishedAt']).toBe(
      '2026-12-17T12:00:00.000Z'
    );
  });

  it('says that readers see the old version until then', async () => {
    const result = await publish.run(
      { id: `article:${id}`, at: '2026-12-18 08:00' },
      contextOf({ published: LIVE })
    );

    expect(result.note).toMatch(/until then.*version from before/i);
  });

  it('moves what is planned', async () => {
    const context = contextOf({
      pending: PLANNED,
      latest: { id: 'r2', title: 'Budget' },
    });
    const result = await publish.run(
      { id: `article:${id}`, at: '2026-12-21 08:00' },
      context
    );

    expect(changes(context)[0].variables['publishedAt']).toBe(
      '2026-12-21T07:00:00.000Z'
    );
    expect(result.note).toMatch(/instead of 2026-12-20 08:00/);
  });

  it('says that a newer draft takes the place of what was planned', async () => {
    const result = await publish.run(
      { id: `article:${id}`, at: '2026-12-21 08:00' },
      contextOf({ pending: PLANNED })
    );

    expect(result.note).toMatch(
      /version planned for 2026-12-20 08:00.*not.*any more/
    );
  });

  it.each([
    [
      'there is nothing new',
      {},
      { published: LIVE, latest: { id: 'r1', title: 'Budget' } },
      /online since 2026-11-03 09:00.*no newer draft/i,
    ],
    [
      'the same version would go offline until then',
      { at: '2026-12-18 08:00' },
      { published: LIVE, latest: { id: 'r1', title: 'Budget' } },
      /online since.*no newer draft/i,
    ],
    [
      'it is planned for that time already',
      { at: '2026-12-20 08:00' },
      { pending: PLANNED, latest: { id: 'r2', title: 'Budget' } },
      /planned for 2026-12-20 08:00 already/,
    ],
    [
      'the time is over',
      { at: '2026-12-16 08:00' },
      {},
      /2026-12-16 08:00 is over.*2026-12-17 13:00.*leave out `at`/,
    ],
    ['there is a day only', { at: '2026-12-18' }, {}, /time of day/],
    ['it is not a time', { at: 'soon' }, {}, /2026-12-18 08:00/],
    ['it has no address', {}, { slug: null }, /address.*slug/],
    [
      'it has no title',
      {},
      { latest: { id: 'r3', title: ' ' } },
      /no title.*save_draft/,
    ],
  ])('refuses if %s', async (_, input, overrides, message) => {
    const context = contextOf(overrides);

    await expect(
      publish.run({ id: `article:${id}`, ...input }, context)
    ).rejects.toThrow(message);
    expect(changes(context)).toEqual([]);
  });

  it.each([
    ['CAN_PUBLISH_ARTICLE', /may not publish articles/],
    ['CAN_PREVIEW', /may not/],
    ['CAN_GET_ARTICLE', /may not/],
  ])('needs the permission %s', async (missing, message) => {
    const context = contextOf(
      {},
      { permissions: ALL.filter(permission => permission !== missing) }
    );

    await expect(publish.run({ id: `article:${id}` }, context)).rejects.toThrow(
      message
    );
    expect(context.asked).toEqual([]);
  });

  it.each(['event:x', 'https://elsewhere.example/a/x'])(
    'refuses to publish %s',
    async value => {
      await expect(publish.run({ id: value }, contextOf())).rejects.toThrow(
        /articles and pages/
      );
    }
  );

  it('publishes the home page, whose address is empty', async () => {
    const context = contextOf({ slug: '', url: '/' }, { kind: 'page' });
    const result = await publish.run({ id: 'https://example.ch/' }, context);

    expect(context.asked[0]).toEqual({
      name: 'PageState',
      variables: { slug: '' },
    });
    expect(changes(context)).toEqual([
      {
        name: 'PublishPage',
        variables: { id, publishedAt: '2026-12-17T12:00:00.000Z' },
      },
    ]);
    expect(result).toMatchObject({
      status: 'published',
      url: 'https://example.ch/',
    });
  });

  it('refuses a page without an address', async () => {
    const context = contextOf({ slug: null }, { kind: 'page' });

    await expect(publish.run({ id: `page:${id}` }, context)).rejects.toThrow(
      /address.*patchPage/
    );
    expect(changes(context)).toEqual([]);
  });

  it('finds an article by an address that looks like an id', async () => {
    const context = fakeContext(
      {
        ArticleState: ({ slug }: any) => ({
          article: slug === 'jahresrueckblick2026' ? content() : null,
        }),
        PublishArticle: { publishArticle: { id } },
      },
      { permissions: ALL, mayWrite: true }
    );
    await publish.run({ id: 'article:jahresrueckblick2026' }, context);

    expect(
      context.asked.map(({ name, variables }) => [name, variables])
    ).toEqual([
      ['ArticleState', { id: 'jahresrueckblick2026' }],
      ['ArticleState', { slug: 'jahresrueckblick2026' }],
      ['PublishArticle', { id, publishedAt: '2026-12-17T12:00:00.000Z' }],
    ]);
  });

  it('says that the person may not publish articles rather than that there is none', async () => {
    const context = fakeContext(
      { PageState: { page: null } },
      {
        permissions: [
          'CAN_PREVIEW',
          'CAN_GET_ARTICLE',
          'CAN_GET_PAGE',
          'CAN_PUBLISH_PAGE',
        ],
        mayWrite: true,
      }
    );

    await expect(publish.run({ id }, context)).rejects.toThrow(
      /may not publish articles/
    );
  });

  it('says if there is no such article', async () => {
    const context = fakeContext(
      { ArticleState: { article: null } },
      { permissions: ALL }
    );

    await expect(publish.run({ id: `article:${id}` }, context)).rejects.toThrow(
      /no article.*search/i
    );
  });
});

describe('unpublish', () => {
  it('takes an article offline', async () => {
    const context = contextOf({
      published: LIVE,
      latest: { id: 'r1', title: 'Budget' },
    });
    const result = await unpublish.run({ id: `article:${id}` }, context);

    expect(changes(context)).toEqual([
      { name: 'UnpublishArticle', variables: { id } },
    ]);
    expect(result).toEqual({
      id: `article:${id}`,
      title: 'Budget',
      status: 'draft',
      url: `https://editor.example.ch/articles/edit/${id}`,
      note: expect.stringMatching(/offline.*kept as a draft/i),
    });
  });

  it('cancels what is planned', async () => {
    const context = contextOf(
      { pending: PLANNED, latest: { id: 'r2', title: 'Budget' } },
      { kind: 'page' }
    );
    const result = await unpublish.run({ id: `page:${id}` }, context);

    expect(changes(context)).toEqual([
      { name: 'UnpublishPage', variables: { id } },
    ]);
    expect(result.note).toMatch(
      /2026-12-20 08:00.*not.*published.*kept as a draft/i
    );
  });

  it('asks before it takes both away', async () => {
    const both = { published: LIVE, pending: PLANNED };
    const context = contextOf(both);

    await expect(
      unpublish.run({ id: `article:${id}` }, context)
    ).rejects.toThrow(/online.*planned for 2026-12-20 08:00.*all: true/s);
    expect(changes(context)).toEqual([]);

    await unpublish.run({ id: `article:${id}`, all: true }, context);

    expect(changes(context)).toHaveLength(1);
  });

  it('refuses if it is not online', async () => {
    const context = contextOf();

    await expect(
      unpublish.run({ id: `article:${id}` }, context)
    ).rejects.toThrow(/not online.*not planned/);
    expect(changes(context)).toEqual([]);
  });
});
