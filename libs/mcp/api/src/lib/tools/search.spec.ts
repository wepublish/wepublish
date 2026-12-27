import { search, SearchInput } from './search';
import { fakeContext } from './testing';
import { tolerantInput } from './tolerant-input';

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
  it('lists the newest when the query is left out, as an empty one does', async () => {
    expect(
      await tolerantInput<SearchInput>(search.inputSchema)[
        '~standard'
      ].validate({ type: 'event' })
    ).toEqual({ value: { query: '', type: 'event' } });
  });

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
      next: 'More articles: call search with {"query":"Gemeinderat","page":2}.',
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
    expect(first.result.next).toBe(
      'There are more: call search with {"query":"Wahl","type":"article","page":2}.'
    );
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

    expect(first.result.next).toMatch(/"page":2/);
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
    expect(result.note).toBe(
      'Page 2 is past the end: all 20 are on page 1. Do not search further.'
    );
  });

  it('says where the last page is if asked for one behind it', async () => {
    const all = Array.from({ length: 25 }, (_, index) => article(`x${index}`));
    const answers = {
      Search: ({ take, skip }: Record<string, number>) => ({
        articles: { totalCount: 25, nodes: all.slice(skip, skip + take) },
      }),
    };
    const typed = await ask(
      { query: 'Wahl', type: 'article', page: 3 },
      answers
    );
    const untyped = await ask({ query: 'Wahl', page: 3 }, answers);

    expect(typed.result.note).toBe(
      'Page 3 is past the end: all 25 are on pages 1 to 2. Do not search further.'
    );
    expect(untyped.result.note).toMatch(/all 25 are on pages 1 to 2\./);
    expect(typed.result).not.toHaveProperty('next');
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
    expect(result.total).toEqual({ article: 20 });
    expect(result).not.toHaveProperty('next');
    expect(result.note).toMatch(/tag: "Verkehr"/);
  });

  it('counts only what it can show if it also looked in titles', async () => {
    const { result } = await ask(
      { query: 'Wahl', type: 'article' },
      {
        Search: {
          articles: {
            totalCount: 5,
            nodes: Array.from({ length: 5 }, (_, index) =>
              article(`x${index}`)
            ),
          },
        },
        SearchWider: {
          articles: {
            totalCount: 57,
            nodes: Array.from({ length: 20 }, (_, index) =>
              article(`y${index}`)
            ),
          },
          tags: none,
        },
      }
    );

    expect(result.results).toHaveLength(20);
    expect(result.total).toEqual({ article: 20 });
    expect(result).not.toHaveProperty('next');
    expect(result.note).toBe(
      '57 articles have "Wahl" in the title, not all are listed. Narrow it down with from and to.'
    );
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
      skip: 10,
    });
  });

  it('goes on after the ten articles of the first page if no kind is given', async () => {
    const all = Array.from({ length: 35 }, (_, index) => article(`x${index}`));
    const answers = {
      Search: ({ take, skip }: Record<string, number>) => ({
        articles: { totalCount: 35, nodes: all.slice(skip, skip + take) },
        phrase: { pages: none },
        events: none,
        authors: none,
        tags: none,
      }),
    };
    const pages = await Promise.all(
      [1, 2, 3].map(page => ask({ query: 'Wahl', page }, answers))
    );
    const shown = pages.flatMap(({ result }) =>
      result.results.map(({ id }) => id)
    );

    expect(shown).toEqual(all.map(({ id }) => `article:${id}`));
    expect(pages.map(({ result }) => result.next)).toEqual([
      'More articles: call search with {"query":"Wahl","page":2}.',
      'There are more: call search with {"query":"Wahl","page":3}.',
      undefined,
    ]);
  });

  it('names every kind with more and the whole call for it', async () => {
    const many = (count: number) => ({ totalCount: count, nodes: [] });
    const { result } = await ask(
      { query: 'Gemeinderat', status: 'published' },
      {
        Search: {
          articles: many(11),
          phrase: { pages: many(1) },
          events: many(4),
          authors: many(3),
          tags: many(5),
        },
      }
    );

    expect(result.next).toBe(
      'More articles: call search with {"query":"Gemeinderat","status":"published","page":2}. ' +
        'More events: call search with {"query":"Gemeinderat","status":"published","type":"event"}. ' +
        'More tags: call search with {"query":"Gemeinderat","status":"published","type":"tag"}.'
    );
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
      expect(result.total).toEqual({ article: 2 });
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

  it('names what it does not know and where to look for it if nothing was found', async () => {
    const { result } = await ask({ query: 'We.Publish' });

    expect(result.note).toMatch(
      /templates.*partner media.*events of other agendas.*new in We\.Publish.*get_schema.*"template".*"peer".*"agenda import".*"changelog".*one other word/i
    );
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

    it('finds articles by every author of that name, those of partners too', async () => {
      const { result, variables, asked } = await ask(
        { query: 'Budget', author: 'Anna Muster' },
        {
          FindAuthor: {
            authors: {
              totalCount: 3,
              nodes: [
                { id: 'a1', name: 'Anna Muster', slug: 'anna-muster' },
                {
                  id: 'p1',
                  name: 'Anna Muster',
                  slug: 'anna-muster-1',
                  peerId: 'peer1',
                  peer: { name: 'Hauptstadt' },
                },
                { id: 'a2', name: 'Anna Musterfrau', slug: 'anna-musterfrau' },
              ],
            },
          },
          Search: {
            articles: { totalCount: 2, nodes: [article('x1'), article('x2')] },
          },
          SearchUnpublished: { drafts: none, planned: none },
        },
        { permissions: ['CAN_PREVIEW', 'CAN_GET_ARTICLE'] }
      );

      expect(variables.articleFilter).toMatchObject({ authors: ['a1', 'p1'] });
      expect(
        asked.find(({ name }) => name === 'SearchUnpublished')?.variables
      ).toMatchObject({ drafts: { authors: ['a1', 'p1'] } });
      expect(result.results).toHaveLength(2);
      expect(result.note).toBe(
        'Several authors are called "Anna Muster", articles by all of them are listed: Anna Muster (slug anna-muster, author:a1), Anna Muster (partner: Hauptstadt, slug anna-muster-1, author:p1). For only one of them, send author: "author:<id>" from the brackets.'
      );
    });

    it.each([
      ['Budget', 'Nothing published has these words.'],
      ['Budget Velo', 'Nothing has all of the words.'],
    ])(
      'names every author of that name when only drafts fit %s',
      async (query, then) => {
        const { result } = await ask(
          { query, author: 'Anna Muster' },
          {
            FindAuthor: {
              authors: {
                totalCount: 2,
                nodes: [
                  { id: 'a1', name: 'Anna Muster', slug: 'anna-muster' },
                  {
                    id: 'p1',
                    name: 'Anna Muster',
                    slug: 'anna-muster-1',
                    peerId: 'peer1',
                    peer: { name: 'Hauptstadt' },
                  },
                ],
              },
            },
            Search: { articles: none },
            SearchUnpublished: {
              drafts: {
                nodes: [
                  {
                    id: 'd1',
                    hidden: false,
                    published: null,
                    latest: {
                      title: 'Budget 2027',
                      preTitle: null,
                      lead: null,
                      publishedAt: null,
                      createdAt: '2026-12-01T10:00:00Z',
                      authors: [],
                    },
                  },
                ],
              },
              planned: { nodes: [] },
            },
          },
          { permissions: ['CAN_PREVIEW', 'CAN_GET_ARTICLE'] }
        );

        expect(result.results).toHaveLength(1);
        expect(result.note).toMatch(
          /^Several authors are called "Anna Muster".*author:p1\)\..*from the brackets\. /
        );
        expect(result.note).toContain(then);
      }
    );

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

    it('takes the id of a tag from an earlier answer', async () => {
      const { variables } = await ask(
        { query: '', tag: 'tag:clx4k2p1c0000qzrmn831i7rn' },
        {
          FindTag: { tags: none },
          Search: { articles: { totalCount: 1, nodes: [article('x1')] } },
        }
      );

      expect(variables.articleFilter).toMatchObject({
        tags: ['clx4k2p1c0000qzrmn831i7rn'],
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

  describe('images', () => {
    const image = (id: string, overrides = {}) => ({
      id,
      title: 'Rathaus Zürich',
      description: 'Fassade im Winter',
      filename: 'dsc_1',
      source: 'Anna Muster',
      width: 1600,
      height: 900,
      tags: ['Zürich', 'Winter'],
      ...overrides,
    });
    const answers = (nodes: unknown[], totalCount = nodes.length) => ({
      SearchImages: { images: { totalCount, nodes } },
    });
    const permissions = ['CAN_GET_IMAGES'];

    it('are found in the library and can be put into a text', async () => {
      const { result, asked } = await ask(
        { query: 'rathaus winter', type: 'image', page: 2 },
        answers([image('i1')], 45),
        { permissions, mayWrite: true }
      );

      expect(asked).toEqual([
        {
          name: 'SearchImages',
          variables: { filter: { text: 'rathaus winter' }, take: 20, skip: 20 },
        },
      ]);
      expect(result).toEqual({
        results: [
          {
            id: 'image:i1',
            title: 'Rathaus Zürich',
            url: 'https://editor.example.ch/images/edit/i1',
            text: 'Fassade im Winter – Credit: Anna Muster – Tags: Zürich, Winter – 1600 × 900',
          },
        ],
        total: { image: 45 },
        note: expect.stringMatching(/save_draft.*!\[caption\]\(image:…\)/),
        next: 'There are more: call search with {"query":"rathaus winter","type":"image","page":3}.',
      });
    });

    it('say where the last page is if asked for one behind it', async () => {
      const { result } = await ask(
        { query: 'Bahnhof', type: 'image', page: 3 },
        answers([], 30),
        { permissions }
      );

      expect(result).toEqual({
        results: [],
        total: { image: 30 },
        note: 'Page 3 is past the end: all 30 are on pages 1 to 2. Do not search further.',
      });
    });

    it('are named by what there is', async () => {
      const { result } = await ask(
        { query: '', type: 'image' },
        answers([
          image('i1', { title: null }),
          image('i2', { title: '', description: null }),
          image('i3', {
            title: null,
            description: null,
            filename: null,
            source: null,
            tags: [],
          }),
        ]),
        { permissions }
      );

      expect(result.results.map(({ title }) => title)).toEqual([
        'Fassade im Winter',
        'dsc_1',
        '(without title)',
      ]);
      expect(result.results[0].text).not.toMatch(/Fassade/);
      expect(result.results.map(({ text }) => text)).toEqual([
        expect.stringMatching(/^No title – /),
        expect.stringMatching(/^No title – /),
        'No title – 1600 × 900',
      ]);
      expect(result).not.toHaveProperty('note');
    });

    it('are looked for by one word if none has all of them', async () => {
      const { result, asked } = await ask(
        { query: 'das Rathaus im Frühling', type: 'image' },
        {
          SearchImages: ({ filter }: any) => ({
            images:
              filter.text === 'Rathaus' ?
                { totalCount: 1, nodes: [image('i1')] }
              : none,
          }),
        },
        { permissions }
      );

      expect(
        asked.map(({ variables }) => (variables as any).filter.text)
      ).toEqual(['das Rathaus im Frühling', 'Frühling', 'Rathaus']);
      expect(result.results).toHaveLength(1);
      expect(result.note).toMatch(/all of the words.*"Rathaus"/);
    });

    it('that are not there are not looked for again and again', async () => {
      const { result } = await ask(
        { query: 'Einhorn', type: 'image' },
        answers([]),
        { permissions, mayWrite: true }
      );

      expect(result.note).toMatch(/no image.*tell the person/i);
    });

    it('need the permission', async () => {
      await expect(
        ask({ query: 'x', type: 'image' }, answers([]))
      ).rejects.toThrow(/may not see.*images/);
    });

    it.each([{ tag: 'x' }, { author: 'x' }, { from: '2026' }])(
      'have no filter %o',
      async filter => {
        await expect(
          ask({ query: 'x', type: 'image', ...filter }, {}, { permissions })
        ).rejects.toThrow(/not with image/);
      }
    );
  });

  describe('what is not published yet', () => {
    const permissions = ['CAN_PREVIEW', 'CAN_GET_ARTICLE', 'CAN_GET_PAGE'];
    const unpublished = (
      id: string,
      title: string,
      { publishedAt = null as string | null, ...overrides } = {}
    ) => ({
      id,
      hidden: false,
      published: null,
      latest: {
        title,
        preTitle: null,
        lead: null,
        publishedAt,
        createdAt: '2026-12-01T10:00:00Z',
        authors: [],
      },
      ...overrides,
    });
    const nothing = {
      drafts: { nodes: [] },
      planned: { nodes: [] },
      draftPages: { nodes: [] },
      plannedPages: { nodes: [] },
    };

    it('is found if nothing published has the words', async () => {
      const { result, asked } = await ask(
        { query: 'Velobrücke Budget' },
        {
          Search: empty,
          SearchUnpublished: {
            ...nothing,
            drafts: {
              nodes: [
                unpublished('d1', 'Budget für die Velobrücke steht'),
                unpublished('d2', 'Die Velobrücke'),
              ],
            },
            planned: {
              nodes: [
                unpublished('d3', 'Velobrücke: Das Budget', {
                  publishedAt: '2026-12-24T05:00:00Z',
                }),
              ],
            },
          },
        },
        { permissions }
      );

      expect(
        asked.find(({ name }) => name === 'SearchUnpublished')?.variables
      ).toMatchObject({
        withArticles: true,
        withPages: true,
        drafts: { draft: true, includeHidden: true, title: 'Velobrücke' },
        planned: { pending: true, includeHidden: true, title: 'Velobrücke' },
      });
      expect(result.results).toEqual([
        {
          id: 'article:d1',
          title: 'Budget für die Velobrücke steht',
          url: 'https://editor.example.ch/articles/edit/d1',
          status: 'draft',
          saved_at: '2026-12-01T11:00+01:00',
        },
        {
          id: 'article:d3',
          title: 'Velobrücke: Das Budget',
          url: 'https://editor.example.ch/articles/edit/d3',
          status: 'scheduled',
          published_at: '2026-12-24T06:00+01:00',
        },
      ]);
      expect(result.note).toMatch(/not published/i);
      expect(result.total).toEqual({ article: 2 });
      expect(result).not.toHaveProperty('next');
    });

    it('counts them and says how to get the rest', async () => {
      const drafts = (count: number) => ({
        ...nothing,
        drafts: {
          nodes: Array.from({ length: count }, (_, index) =>
            unpublished(`d${index}`, `Budget ${index}`)
          ),
        },
      });
      const some = await ask(
        { query: 'Budget', type: 'article' },
        { Search: { articles: none }, SearchUnpublished: drafts(30) },
        { permissions }
      );
      const many = await ask(
        { query: 'Budget', type: 'article' },
        { Search: { articles: none }, SearchUnpublished: drafts(100) },
        { permissions }
      );

      expect(some.result.results).toHaveLength(20);
      expect(some.result.total).toEqual({ article: 30 });
      expect(some.result.next).toBe(
        'There are more: call search with {"query":"Budget","type":"article","page":2}.'
      );
      expect(some.result.note).not.toMatch(/at least/);
      expect(many.result.total).toEqual({ article: 100 });
      expect(many.result.note).toMatch(/At least 100 fit, perhaps more\./);
    });

    it('pages through them when nothing has the words as they stand', async () => {
      const all = Array.from({ length: 30 }, (_, index) =>
        unpublished(`d${index}`, `Budget ${index} im Entwurf`)
      );
      const answers = {
        Search: { articles: none },
        SearchUnpublished: { ...nothing, drafts: { nodes: all } },
      };
      const input = {
        query: 'Budget Entwurf',
        type: 'article',
        status: 'draft',
      } as const;
      const pages = await Promise.all(
        [1, 2, 3].map(
          async page =>
            (await ask({ ...input, page }, answers, { permissions })).result
        )
      );

      expect(
        pages.flatMap(({ results }) => results.map(({ id }) => id))
      ).toEqual(all.map(({ id }) => `article:${id}`));
      expect(pages.map(({ next }) => next)).toEqual([
        'There are more: call search with {"query":"Budget Entwurf","type":"article","status":"draft","page":2}.',
        undefined,
        undefined,
      ]);
      expect(pages[2].note).toBe(
        'Page 3 is past the end: all 30 are on pages 1 to 2. Do not search further.'
      );
    });

    it('pages through drafts of articles and pages alike without a kind', async () => {
      const all = Array.from({ length: 15 }, (_, index) =>
        unpublished(`d${index}`, `Budget ${index}`)
      );
      const answers = {
        Search: empty,
        SearchUnpublished: { ...nothing, drafts: { nodes: all } },
      };
      const first = await ask({ query: 'Budget' }, answers, { permissions });
      const second = await ask({ query: 'Budget', page: 2 }, answers, {
        permissions,
      });

      expect(first.result.results).toHaveLength(10);
      expect(first.result.next).toBe(
        'There are more: call search with {"query":"Budget","page":2}.'
      );
      expect(
        second.asked.find(({ name }) => name === 'SearchUnpublished')?.variables
      ).toMatchObject({ withArticles: true, withPages: true });
      expect(second.result.results.map(({ id }) => id)).toEqual(
        all.slice(10).map(({ id }) => `article:${id}`)
      );
      expect(second.result).not.toHaveProperty('next');
    });

    it('says what is online although only its newer draft has the words', async () => {
      const { result } = await ask(
        { query: 'Haushalt' },
        {
          Search: empty,
          SearchUnpublished: {
            ...nothing,
            drafts: {
              nodes: [
                unpublished('x1', 'Haushalt 2027: Stadtrat spart', {
                  published: { id: 'r1' },
                }),
                unpublished('d1', 'Haushalt der Kantone'),
              ],
            },
          },
        },
        { permissions }
      );

      expect(result.results.map(({ id, status }) => [id, status])).toEqual([
        ['article:x1', 'published'],
        ['article:d1', 'draft'],
      ]);
      expect(result.note).toMatch(
        /status published are online.*only their newer draft/i
      );
      expect(result.note).toMatch(/draft or scheduled are not published yet/i);
    });

    it('says so for some of the words, too', async () => {
      const { result } = await ask(
        { query: 'Artikel über Solardächer Altstadt', type: 'article' },
        {
          Search: { articles: none },
          SearchUnpublished: ({ drafts }: any) =>
            drafts.title ? nothing : (
              {
                ...nothing,
                drafts: {
                  nodes: [
                    unpublished('x1', 'Sonne', {
                      published: { id: 'r1' },
                      latest: {
                        title: 'Sonne vom Dach',
                        lead: 'In der Altstadt sind Solardächer erlaubt',
                        createdAt: '2026-12-01T10:00:00Z',
                      },
                    }),
                  ],
                },
              }
            ),
        },
        { permissions }
      );

      expect(result.results.map(({ status }) => status)).toEqual(['published']);
      expect(result.note).toMatch(/some of the words.*online/i);
      expect(result.note).not.toMatch(/not published yet/i);
    });

    it('is named below what is published', async () => {
      const { result } = await ask(
        { query: 'Budget', type: 'article' },
        {
          Search: {
            articles: { totalCount: 1, nodes: [article('x1')] },
          },
          SearchUnpublished: {
            ...nothing,
            drafts: {
              nodes: [
                unpublished('x1', 'Budget', { published: { id: 'r' } }),
                unpublished('d1', 'Budget 2028'),
              ],
            },
          },
        },
        { permissions }
      );

      expect(result.results.map(({ id }) => id)).toEqual(['article:x1']);
      expect(result.note).toMatch(
        /not published.*"Budget 2028" \(article:d1\)/i
      );
      expect(result.note).not.toMatch(/x1/);
    });

    it('is found by its lead and by some of the words in the end', async () => {
      const { result, asked } = await ask(
        { query: 'Artikel über Solardächer Altstadt', type: 'article' },
        {
          Search: { articles: none },
          SearchUnpublished: ({ drafts }: any) =>
            drafts.title ? nothing : (
              {
                ...nothing,
                drafts: {
                  nodes: [
                    unpublished('d1', 'Verkehr'),
                    unpublished('d2', 'Sonne', {
                      latest: {
                        title: 'Sonne vom Dach',
                        lead: 'In der Altstadt sind Solardächer erlaubt',
                        createdAt: '2026-12-01T10:00:00Z',
                      },
                    }),
                  ],
                },
              }
            ),
        },
        { permissions }
      );

      expect(
        asked.filter(({ name }) => name === 'SearchUnpublished')
      ).toHaveLength(2);
      expect(result.results.map(({ id }) => id)).toEqual(['article:d2']);
      expect(result.note).toMatch(/some of the words.*not published yet/i);
    });

    it('is found by several words with status, too', async () => {
      const { result } = await ask(
        { query: 'Budget Velobrücke', type: 'article', status: 'draft' },
        {
          Search: { articles: none },
          SearchUnpublished: {
            ...nothing,
            drafts: {
              nodes: [unpublished('d1', 'Velobrücke sprengt das Budget')],
            },
            planned: { nodes: [unpublished('d2', 'Budget Velobrücke')] },
          },
        },
        { permissions }
      );

      expect(result.results.map(({ id }) => id)).toEqual(['article:d1']);
    });

    it.each<[string, SearchInput, string[]]>([
      ['the person may not see it', { query: 'Budget' }, []],
      ['nothing is asked for', { query: '' }, permissions],
      ['days are asked for', { query: 'Budget', from: '2026' }, permissions],
      [
        'something else is asked for',
        { query: 'Budget', type: 'event' },
        permissions,
      ],
    ])('is not looked for if %s', async (_, input, permissions) => {
      const { asked } = await ask(input, { Search: empty }, { permissions });

      expect(asked.map(({ name }) => name)).not.toContain('SearchUnpublished');
    });

    it('is not looked for on a further page of what is published', async () => {
      const { asked } = await ask(
        { query: 'Budget', page: 2 },
        { Search: { articles: { totalCount: 25, nodes: [] } } },
        { permissions }
      );

      expect(asked.map(({ name }) => name)).not.toContain('SearchUnpublished');
    });

    it('says to stop if nothing is there at all', async () => {
      const { result } = await ask(
        { query: 'Einhorn' },
        { Search: empty, SearchUnpublished: nothing },
        { permissions }
      );

      expect(result.results).toEqual([]);
      expect(result.note).toMatch(/nothing found.*drafts.*tell the person/i);
    });
  });

  it.each<[SearchInput, RegExp]>([
    [{ query: '', type: 'tag', author: 'Anna' }, /author.*article/],
    [{ query: '', type: 'author', from: '2026' }, /from.*article/],
    [{ query: '', type: 'page', author: 'Anna' }, /author.*article/],
  ])('refuses a filter that has no effect: %o', async (input, message) => {
    await expect(ask(input)).rejects.toThrow(message);
  });

  describe('words that must not be in the text', () => {
    it.each([
      '-Basel',
      '-Basel -Zürich',
      '- Basel',
      '--Basel',
      '-"Basel Stadt"',
      'Basel or -Zürich',
      'Basel OR Zürich or -Bern',
      '!!! -Basel',
    ])('asks for a word that must be in the text: %s', async query => {
      const context = fakeContext({});

      await expect(search.run({ query }, context)).rejects.toThrow(
        /Add a word that must be in the text/
      );
      expect(context.asked).toEqual([]);
    });

    it.each([
      'Basel -Zürich',
      '-Basel Zürich',
      '"-Basel"',
      'Basel-Stadt',
      'Basel or Zürich -Bern',
      '"Basel Stadt" -Zürich',
    ])('searches with a word that must be in the text: %s', async query => {
      const { variables } = await ask({ query });

      expect(variables.articleFilter.body).toBe(query);
    });

    it.each<SearchInput>([
      { query: '-Basel', type: 'event' },
      { query: '-Basel', type: 'author' },
      { query: '-Basel', type: 'tag' },
    ])('leaves names alone: %o', async input => {
      const { searches } = await ask(input);

      expect(searches).toBe(1);
    });
  });
});
