import { search, SearchInput } from './search';
import { fakeContext } from './testing';

const author = (id: string, name: string) => ({ author: { id, name } });

const article = (id: string, overrides: Record<string, unknown> = {}) => ({
  id,
  url: `https://example.ch/a/${id}`,
  hidden: false,
  published: {
    title: `Title ${id}`,
    preTitle: null,
    lead: 'Lead',
    publishedAt: '2026-11-03T13:05:00Z',
    authors: [author('a1', 'Anna Muster')],
  },
  ...overrides,
});

const none = { totalCount: 0, nodes: [] };

const empty = {
  articles: none,
  phrase: { pages: none },
  events: none,
  authors: none,
  tags: none,
};

const ask = async (
  input: SearchInput,
  answers: Parameters<typeof fakeContext>[0] = { Search: empty },
  overrides: Parameters<typeof fakeContext>[1] = {}
) => {
  const context = fakeContext(
    { SearchWider: { articles: none, tags: none }, ...answers },
    overrides
  );
  const result = await search.run(input, context);
  const variablesOf = (wanted: string) =>
    context.asked.filter(({ name }) => name === wanted).at(-1)
      ?.variables as Record<string, any>;

  return {
    result,
    asked: context.asked,
    searches: context.asked.filter(({ name }) => name === 'Search').length,
    variables: variablesOf('Search'),
    wider: variablesOf('SearchWider'),
  };
};

describe('search', () => {
  it('looks in everything and answers with what ChatGPT expects', async () => {
    const { result, variables } = await ask(
      { query: 'Gemeinderat' },
      {
        Search: {
          articles: { totalCount: 12, nodes: [article('x1')] },
          phrase: {
            pages: {
              totalCount: 1,
              nodes: [
                {
                  id: 'p1',
                  url: '/gemeinderat',
                  hidden: true,
                  published: {
                    title: 'Gemeinderat',
                    description: null,
                    publishedAt: '2026-01-01T00:00:00Z',
                  },
                },
              ],
            },
          },
          events: {
            totalCount: 1,
            nodes: [
              {
                id: 'e1',
                url: 'https://example.ch/event/e1',
                name: 'Sitzung Gemeinderat',
                lead: null,
                location: 'Rathaus',
                startsAt: '2026-12-20T18:00:00Z',
                endsAt: null,
              },
            ],
          },
          authors: none,
          tags: {
            totalCount: 1,
            nodes: [
              {
                id: 't1',
                url: 'https://example.ch/a/tag/Gemeinderat',
                tag: 'Gemeinderat',
                type: 'Article',
              },
            ],
          },
        },
      }
    );

    expect(result).toEqual({
      results: [
        {
          id: 'article:x1',
          title: 'Title x1',
          url: 'https://example.ch/a/x1',
          published_at: '2026-11-03T14:05+01:00',
          authors: 'Anna Muster',
          text: 'Lead',
        },
        {
          id: 'page:p1',
          title: 'Gemeinderat',
          url: 'https://example.ch/gemeinderat',
          published_at: '2026-01-01T01:00+01:00',
          hidden: true,
        },
        {
          id: 'event:e1',
          title: 'Sitzung Gemeinderat',
          url: 'https://example.ch/event/e1',
          starts_at: '2026-12-20T19:00+01:00',
          text: 'Rathaus',
        },
        {
          id: 'tag:t1',
          title: 'Gemeinderat',
          url: 'https://example.ch/a/tag/Gemeinderat',
          text: 'Tag for: article',
        },
      ],
      total: { article: 12, page: 1, event: 1, author: 0, tag: 1 },
      next: expect.stringMatching(/type.*page/),
    });
    expect(variables).toMatchObject({
      withArticles: true,
      withPhrase: true,
      withPages: false,
      withEvents: true,
      withAuthors: true,
      withTags: true,
      live: true,
      articleFilter: {
        body: 'Gemeinderat',
        published: true,
        includeHidden: true,
      },
      articleSort: 'PublishedAt',
    });
  });

  it('shows the newest articles if nothing is asked for', async () => {
    const { variables, result } = await ask(
      { query: ' ' },
      { Search: { articles: { totalCount: 1, nodes: [article('x1')] } } }
    );

    expect(variables).toMatchObject({
      withArticles: true,
      withPhrase: false,
      withPages: false,
      withEvents: false,
      withAuthors: false,
      withTags: false,
      take: 20,
      skip: 0,
    });
    expect(variables.articleFilter).not.toHaveProperty('body');
    expect(result).not.toHaveProperty('next');
  });

  it('looks only for articles if it filters by what only they have', async () => {
    const { variables } = await ask(
      { query: 'Wahl', from: '2026-11', to: '2026-11' },
      { Search: { articles: { totalCount: 1, nodes: [article('x1')] } } }
    );

    expect(variables).toMatchObject({
      withArticles: true,
      withPhrase: false,
      withEvents: false,
      articleFilter: {
        body: 'Wahl',
        publicationDateFrom: {
          comparison: 'GreaterThanOrEqual',
          date: '2026-10-31T23:00:00.000Z',
        },
        publicationDateTo: {
          comparison: 'LowerThan',
          date: '2026-11-30T23:00:00.000Z',
        },
      },
    });
  });

  it('pages on, and says so', async () => {
    const full = {
      articles: {
        totalCount: 45,
        nodes: Array.from({ length: 20 }, (_, index) => article(`x${index}`)),
      },
    };
    const first = await ask(
      { query: 'Wahl', type: 'article' },
      { Search: full }
    );
    const last = await ask(
      { query: 'Wahl', type: 'article', page: 3 },
      { Search: full }
    );

    expect(first.variables).toMatchObject({ take: 20, skip: 0 });
    expect(first.result.next).toMatch(/page: 2/);
    expect(last.variables).toMatchObject({ take: 20, skip: 40 });
    expect(last.result).not.toHaveProperty('next');
  });

  it('pages on among the articles with any of the words too', async () => {
    const none = { articles: { totalCount: 0, nodes: [] } };
    const some = {
      articles: {
        totalCount: 45,
        nodes: Array.from({ length: 20 }, (_, index) => article(`x${index}`)),
      },
    };
    const answers = {
      Search: ({ articleFilter }: Record<string, any>) =>
        articleFilter.body.includes(' or ') ? some : none,
    };
    const input = { query: 'Velo Mars', type: 'article' } as const;
    const first = await ask(input, answers);
    const second = await ask({ ...input, page: 2 }, answers);

    expect(first.result.next).toMatch(/page: 2/);
    expect(second.variables).toMatchObject({
      skip: 20,
      articleFilter: { body: 'Velo or Mars' },
    });
    expect(second.result.results).toHaveLength(20);
    expect(second.result.note).toMatch(/any of them/);
  });

  it('does not look for other articles behind the last page', async () => {
    const { result, asked } = await ask(
      { query: 'Velo Mars', type: 'article', page: 2 },
      { Search: { articles: { totalCount: 20, nodes: [] } } }
    );

    expect(asked).toHaveLength(1);
    expect(result.results).toEqual([]);
  });

  it('does not promise a second page for articles it found by their tag', async () => {
    const { result } = await ask(
      { query: 'Verkehr', type: 'article' },
      {
        Search: { articles: { totalCount: 1, nodes: [article('x1')] } },
        SearchWider: ({ withTags }: Record<string, unknown>) =>
          withTags ?
            { tags: { nodes: [{ id: 't1', tag: 'Verkehr' }] } }
          : {
              articles: {
                totalCount: 45,
                nodes: Array.from({ length: 20 }, (_, index) =>
                  article(`y${index}`)
                ),
              },
            },
      }
    );

    expect(result.results).toHaveLength(20);
    expect(result).not.toHaveProperty('next');
    expect(result.note).toMatch(/tag: "Verkehr"/);
  });

  it('pages through articles if no kind is given', async () => {
    const { variables } = await ask(
      { query: 'Wahl', page: 2 },
      { Search: { articles: { totalCount: 30, nodes: [article('x1')] } } }
    );

    expect(variables).toMatchObject({
      withArticles: true,
      withTags: false,
      take: 20,
      skip: 20,
    });
  });

  it('tries any of the words if not all are found', async () => {
    const exact = await ask({
      query: 'Budget "offene Fragen"',
      type: 'article',
    });

    expect(exact.searches).toBe(1);

    const second = await ask(
      { query: 'Budget  Gemeinderat', type: 'article' },
      {
        Search: ({ articleFilter }: any) => ({
          articles:
            articleFilter.body === 'Budget or Gemeinderat' ?
              { totalCount: 1, nodes: [article('x1')] }
            : none,
        }),
      }
    );

    expect(second.searches).toBe(2);
    expect(second.result.note).toMatch(/all.*words.*any/i);
  });

  describe('with a word that is only part of one or only a tag', () => {
    const ids = ({ results }: { results: { id: string }[] }) =>
      results.map(({ id }) => id);

    it('finds it in titles, like Velo in Velobrücke', async () => {
      const { result, wider } = await ask(
        { query: 'Velo', type: 'article' },
        {
          Search: {
            articles: { totalCount: 1, nodes: [article('x1')] },
          },
          SearchWider: {
            articles: { totalCount: 2, nodes: [article('x1'), article('x2')] },
            tags: none,
          },
        }
      );

      expect(ids(result)).toEqual(['article:x1', 'article:x2']);
      expect(result.total).toEqual({ article: 2 });
      expect(wider).toMatchObject({
        withArticles: true,
        articleFilter: { title: 'Velo', published: true, includeHidden: true },
        withTags: true,
        tagFilter: { tag: 'Velo', type: 'Article' },
      });
    });

    it('finds two words written as one', async () => {
      const { wider } = await ask({ query: 'Velo Brücke' });

      expect(wider.articleFilter).toMatchObject({ title: 'VeloBrücke' });
    });

    it('finds the articles with the tag of that name', async () => {
      const { result, asked } = await ask(
        { query: 'verkehr', type: 'article', from: '2026-11' },
        {
          Search: { articles: none },
          SearchWider: ({ articleFilter, withTags }: any) =>
            articleFilter?.tags ?
              {
                articles: {
                  totalCount: 45,
                  nodes: [article('x3'), article('x4')],
                },
              }
            : {
                articles: none,
                tags: withTags && {
                  nodes: [
                    { id: 't0', tag: 'Nachtverkehr' },
                    { id: 't1', tag: 'Verkehr' },
                  ],
                },
              },
        }
      );

      expect(ids(result)).toEqual(['article:x3', 'article:x4']);
      expect(result.total).toEqual({ article: 45 });
      expect(result.note).toMatch(/tag "Verkehr".*tag: "Verkehr"/);
      expect(asked.at(-1)?.variables).toMatchObject({
        articleFilter: {
          tags: ['t1'],
          published: true,
          publicationDateFrom: expect.anything(),
        },
        withTags: false,
      });
      expect(asked.at(-1)?.variables).not.toHaveProperty('articleFilter.title');
    });

    it.each<[string, SearchInput]>([
      ['nothing is asked for', { query: '' }],
      ['a tag is given', { query: 'Velo', tag: 't1234567890123456789' }],
      ['another kind is asked for', { query: 'Velo', type: 'event' }],
      ['it pages on', { query: 'Velo', page: 2 }],
    ])('does not look further if %s', async (_, input) => {
      const { wider } = await ask(input, {
        Search: empty,
        FindTag: { tags: none },
      });

      expect(wider).toBeUndefined();
    });

    it('does not look further if there is enough already', async () => {
      const { wider } = await ask(
        { query: 'Velo', type: 'article' },
        {
          Search: {
            articles: {
              totalCount: 20,
              nodes: Array.from({ length: 20 }, (_, index) =>
                article(`x${index}`)
              ),
            },
          },
        }
      );

      expect(wider).toBeUndefined();
    });
  });

  it('says what to do if nothing was found', async () => {
    const { result, searches } = await ask({
      query: 'Budget',
      type: 'article',
    });

    expect(searches).toBe(1);
    expect(result.results).toEqual([]);
    expect(result.note).toMatch(/nothing found/i);
  });

  it('keeps long leads short and leaves out what is empty', async () => {
    const { result } = await ask(
      { query: 'x', type: 'article' },
      {
        Search: {
          articles: {
            totalCount: 1,
            nodes: [
              article('x1', {
                published: {
                  title: ' ',
                  preTitle: null,
                  lead: 'wort '.repeat(200),
                  publishedAt: '2026-11-03T13:05:00Z',
                  authors: [],
                },
              }),
            ],
          },
        },
      }
    );

    expect(result.results[0].text?.length).toBeLessThanOrEqual(301);
    expect(result.results[0].text).toMatch(/…$/);
    expect(result.results[0].title).toBe('(without title)');
    expect(result.results[0]).not.toHaveProperty('authors');
  });

  describe('drafts', () => {
    const draft = article('d1', {
      published: undefined,
      latest: {
        title: 'Draft',
        preTitle: null,
        lead: null,
        publishedAt: null,
        createdAt: '2026-12-01T10:00:00Z',
        authors: [],
      },
    });

    it('are found by words of their title and lead to the editor', async () => {
      const { result, variables } = await ask(
        { query: 'Budget', type: 'article', status: 'draft' },
        { Search: { articles: { totalCount: 1, nodes: [draft] } } },
        { permissions: ['CAN_GET_ARTICLE', 'CAN_PREVIEW'] }
      );

      expect(variables).toMatchObject({
        live: false,
        articleSort: 'ModifiedAt',
        articleFilter: { title: 'Budget', draft: true, includeHidden: true },
      });
      expect(variables.articleFilter).not.toHaveProperty('published');
      expect(variables.articleFilter).not.toHaveProperty('body');
      expect(result.results).toEqual([
        {
          id: 'article:d1',
          title: 'Draft',
          url: 'https://editor.example.ch/articles/edit/d1',
          saved_at: '2026-12-01T11:00+01:00',
        },
      ]);
    });

    it('that are scheduled say when they go live', async () => {
      const { result, variables } = await ask(
        { query: '', status: 'scheduled' },
        {
          Search: {
            articles: {
              totalCount: 1,
              nodes: [
                article('d1', {
                  published: undefined,
                  latest: {
                    title: 'Soon',
                    publishedAt: '2026-12-24T05:00:00Z',
                    createdAt: '2026-12-01T10:00:00Z',
                    authors: [],
                  },
                }),
              ],
            },
          },
        },
        { permissions: ['CAN_GET_ARTICLE', 'CAN_PREVIEW'] }
      );

      expect(variables.articleFilter).toMatchObject({ pending: true });
      expect(result.results[0]).toMatchObject({
        published_at: '2026-12-24T06:00+01:00',
      });
    });

    it.each([[[]], [['CAN_GET_ARTICLE']], [['CAN_PREVIEW']]])(
      'are refused with only the permissions %o',
      async permissions => {
        await expect(
          ask({ query: '', status: 'draft' }, {}, { permissions })
        ).rejects.toThrow(/may not see drafts/);
      }
    );

    it('exist for articles and pages only', async () => {
      await expect(
        ask(
          { query: '', type: 'event', status: 'draft' },
          {},
          { permissions: ['CAN_GET_ARTICLE', 'CAN_GET_PAGE', 'CAN_PREVIEW'] }
        )
      ).rejects.toThrow(/article.*page/);
    });
  });

  describe('by author and tag', () => {
    const people = (...names: [string, string][]) => ({
      authors: {
        totalCount: names.length,
        nodes: names.map(([id, name]) => ({ id, name })),
      },
    });

    it('finds them by name', async () => {
      const { variables, asked } = await ask(
        { query: '', author: 'anna muster', tag: 'Politik' },
        {
          FindAuthor: people(['a2', 'Anna Musterfrau'], ['a1', 'Anna Muster']),
          FindTag: {
            tags: { totalCount: 1, nodes: [{ id: 't1', tag: 'Politik' }] },
          },
          Search: { articles: { totalCount: 1, nodes: [article('x1')] } },
        }
      );

      expect(variables.articleFilter).toMatchObject({
        authors: ['a1'],
        tags: ['t1'],
      });
      expect(asked.find(({ name }) => name === 'FindTag')?.variables).toEqual({
        filter: { tag: 'Politik', type: 'Article' },
      });
    });

    it('takes an id from an earlier answer', async () => {
      const { variables } = await ask(
        { query: '', author: 'author:clx4k2p1c0000qzrmn831i7rn' },
        {
          FindAuthor: people(),
          Search: { articles: { totalCount: 1, nodes: [article('x1')] } },
        }
      );

      expect(variables.articleFilter).toMatchObject({
        authors: ['clx4k2p1c0000qzrmn831i7rn'],
      });
    });

    it('asks back if several have that name', async () => {
      await expect(
        ask(
          { query: '', author: 'Anna' },
          { FindAuthor: people(['a1', 'Anna Muster'], ['a2', 'Anna Keller']) }
        )
      ).rejects.toThrow(/Anna Muster \(author:a1\).*Anna Keller \(author:a2\)/);
    });

    it('says if nobody has that name', async () => {
      await expect(
        ask({ query: '', author: 'Nobody' }, { FindAuthor: people() })
      ).rejects.toThrow(/no author.*Nobody/i);
    });

    it('filters events by tags for events', async () => {
      const { asked, variables } = await ask(
        { query: '', type: 'event', tag: 'Konzert' },
        {
          FindTag: {
            tags: { totalCount: 1, nodes: [{ id: 't2', tag: 'Konzert' }] },
          },
          Search: { events: none },
        }
      );

      expect(asked[0].variables).toEqual({
        filter: { tag: 'Konzert', type: 'Event' },
      });
      expect(variables.eventFilter).toMatchObject({ tags: ['t2'] });
    });
  });

  describe('events', () => {
    it('are the next ones if nothing is asked for', async () => {
      const { variables } = await ask(
        { query: '', type: 'event' },
        { Search: { events: none } }
      );

      expect(variables).toMatchObject({
        withEvents: true,
        withArticles: false,
        eventFilter: { upcomingOnly: true },
        eventOrder: 'Ascending',
      });
    });

    it('say in which order they come', async () => {
      const events = {
        totalCount: 1,
        nodes: [{ id: 'e1', name: 'Podium', startsAt: '2027-01-20T18:00:00Z' }],
      };

      expect(
        (await ask({ query: '', type: 'event' }, { Search: { events } })).result
          .note
      ).toMatch(/next one first/);
      expect(
        (await ask({ query: 'Podium', type: 'event' }, { Search: { events } }))
          .result.note
      ).toBeUndefined();
    });

    it('are those of the days asked for', async () => {
      const { variables } = await ask(
        {
          query: 'Konzert',
          type: 'event',
          from: '2026-12-01',
          to: '2026-12-31',
        },
        { Search: { events: none } }
      );

      expect(variables).toMatchObject({
        eventFilter: {
          name: 'Konzert',
          from: '2026-11-30T23:00:00.000Z',
          to: '2026-12-31T22:59:59.999Z',
        },
        eventOrder: 'Ascending',
      });
    });
  });

  it('finds pages by date and tag through their title', async () => {
    const { variables } = await ask(
      { query: 'Über', type: 'page', from: '2026' },
      { Search: { pages: none } }
    );

    expect(variables).toMatchObject({
      withPages: true,
      withPhrase: false,
      pageFilter: {
        title: 'Über',
        published: true,
        includeHidden: true,
        publicationDateFrom: { comparison: 'GreaterThanOrEqual' },
      },
    });
  });

  it.each<[SearchInput, RegExp]>([
    [{ query: '', type: 'tag', author: 'Anna' }, /author.*article/],
    [{ query: '', type: 'author', from: '2026' }, /from.*article/],
    [{ query: '', type: 'page', author: 'Anna' }, /author.*article/],
  ])('refuses a filter that has no effect: %o', async (input, message) => {
    await expect(ask(input)).rejects.toThrow(message);
  });
});
