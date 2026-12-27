import * as vm from 'node:vm';
import { renderBlocks } from '../content/content-markdown';
import { fetchContent, FetchInput } from './fetch';
import { fakeContext } from './testing';

const id = 'clx4k2p1c0000qzrmn831i7rn';

const text = (words: string) => ({
  __typename: 'RichTextBlock',
  richText: {
    type: 'doc',
    content: [{ type: 'paragraph', content: [{ type: 'text', text: words }] }],
  },
});

const revision = (revisionId: string, overrides = {}) => ({
  id: revisionId,
  title: 'Budget 2027',
  preTitle: 'Gemeinderat',
  lead: 'Der Lead',
  publishedAt: '2026-11-03T13:05:00Z',
  createdAt: '2026-11-03T12:00:00Z',
  authors: [
    { role: null, author: { id: 'a1', name: 'Anna Muster' } },
    { role: 'Fotos', author: { id: 'a2', name: 'Beat Keller' } },
  ],
  blocks: [
    { __typename: 'TitleBlock', title: 'Budget 2027', lead: 'Der Lead' },
    text('Erster Absatz.'),
  ],
  ...overrides,
});

const article = (overrides = {}) => ({
  id,
  url: 'https://example.ch/a/budget',
  hidden: false,
  tags: [{ id: 't1', tag: 'Politik' }],
  published: revision('r1'),
  latest: { id: 'r1', createdAt: '2026-11-03T12:00:00Z' },
  ...overrides,
});

const page = (overrides = {}) => ({
  id,
  url: 'https://example.ch/impressum',
  hidden: false,
  tags: [],
  published: {
    id: 'r1',
    title: 'Impressum',
    description: 'Wer wir sind',
    publishedAt: '2026-11-03T13:05:00Z',
    createdAt: '2026-11-03T12:00:00Z',
    blocks: [text('Adresse')],
  },
  latest: { id: 'r1', createdAt: '2026-11-03T12:00:00Z' },
  ...overrides,
});

const ALL = ['CAN_GET_ARTICLE', 'CAN_GET_PAGE', 'CAN_PREVIEW'];

const ask = async (
  input: FetchInput,
  answers: Parameters<typeof fakeContext>[0],
  overrides: Parameters<typeof fakeContext>[1] = { permissions: ALL }
) => {
  const context = fakeContext(answers, overrides);

  return {
    result: await fetchContent.run(input, context),
    asked: context.asked,
  };
};

describe('fetch', () => {
  it('answers with an article as Markdown and what ChatGPT expects', async () => {
    const { result, asked } = await ask(
      { id: `article:${id}` },
      { FetchArticle: { article: article() } }
    );

    expect(result).toEqual({
      id: `article:${id}`,
      title: 'Budget 2027',
      url: 'https://example.ch/a/budget',
      metadata: {
        status: 'published',
        published_at: '2026-11-03T14:05+01:00',
        pre_title: 'Gemeinderat',
        lead: 'Der Lead',
        authors: 'Anna Muster, Beat Keller (Fotos)',
        tags: 'Politik',
        revision: 'r1',
        edit_url: `https://editor.example.ch/articles/edit/${id}`,
      },
      text: '[[block 0: title – Budget 2027 – Der Lead]]\n\nErster Absatz.',
    });
    expect(asked).toEqual([
      { name: 'FetchArticle', variables: { id, draft: false, teasers: true } },
    ]);
  });

  it('says if there is unpublished work', async () => {
    const { result } = await ask(
      { id: `article:${id}` },
      {
        FetchArticle: {
          article: article({
            latest: { id: 'r2', createdAt: '2026-12-01T12:00:00Z' },
          }),
        },
      }
    );

    expect(result.note).toMatch(/newer.*2026-12-01T13:00\+01:00.*draft/i);
    expect(result.metadata).not.toHaveProperty('revision');
  });

  it('reads the newest version if asked for the draft', async () => {
    const { result, asked } = await ask(
      { id: `article:${id}`, version: 'draft' },
      {
        FetchArticle: ({ draft }: any) => ({
          article:
            draft ?
              article({
                published: { id: 'r1' },
                latest: revision('r2', { title: 'Neu', publishedAt: null }),
              })
            : undefined,
        }),
      }
    );

    expect(asked).toHaveLength(1);
    expect(result).toMatchObject({
      title: 'Neu',
      metadata: { status: 'draft', revision: 'r2' },
    });
    expect(result.metadata).not.toHaveProperty('published_at');
  });

  it('says if there is no newer draft', async () => {
    const { result } = await ask(
      { id: `article:${id}`, version: 'draft' },
      {
        FetchArticle: {
          article: article({ published: { id: 'r2' }, latest: revision('r2') }),
        },
      }
    );

    expect(result.metadata).toMatchObject({
      status: 'published',
      revision: 'r2',
    });
    expect(result.note).toMatch(/no newer draft/i);
  });

  it('reads the draft if nothing was published yet', async () => {
    const { result, asked } = await ask(
      { id: `article:${id}` },
      {
        FetchArticle: ({ draft }: any) => ({
          article: article({
            published: null,
            latest:
              draft ?
                revision('r2', { publishedAt: '2026-12-24T05:00:00Z' })
              : { id: 'r2', createdAt: '2026-12-01T12:00:00Z' },
          }),
        }),
      }
    );

    expect(asked).toHaveLength(2);
    expect(result).toMatchObject({
      url: `https://editor.example.ch/articles/edit/${id}`,
      metadata: {
        status: 'scheduled',
        published_at: '2026-12-24T06:00+01:00',
        revision: 'r2',
      },
    });
  });

  it('gives no revision to whom it hides blocks from', async () => {
    const { result } = await ask(
      { id: `article:${id}` },
      { FetchArticle: { article: article() } },
      { permissions: [] }
    );

    expect(result.metadata).not.toHaveProperty('revision');
  });

  it('refuses a draft to whom may not see it', async () => {
    await expect(
      ask(
        { id: `article:${id}`, version: 'draft' },
        { FetchArticle: { article: article() } },
        { permissions: [] }
      )
    ).rejects.toThrow(/may not see drafts/);
  });

  it.each([
    [
      'https://example.ch/a/budget',
      { slug: 'budget', draft: false, teasers: true },
    ],
    [
      `https://editor.example.ch/articles/edit/${id}`,
      { id, draft: true, teasers: true },
    ],
  ])('reads a pasted link: %s', async (link, variables) => {
    const { asked } = await ask(
      { id: link },
      {
        FetchArticle: {
          article: article({
            published: revision('r1'),
            latest: revision('r1'),
          }),
        },
      }
    );

    expect(asked).toEqual([{ name: 'FetchArticle', variables }]);
  });

  it('reads the front page', async () => {
    const { result, asked } = await ask(
      { id: 'https://example.ch/' },
      { FetchPage: { page: page() } }
    );

    expect(asked).toEqual([
      {
        name: 'FetchPage',
        variables: { slug: '', draft: false, teasers: true },
      },
    ]);
    expect(result).toMatchObject({
      id: `page:${id}`,
      title: 'Impressum',
      metadata: {
        lead: 'Wer wir sind',
        edit_url: `https://editor.example.ch/pages/edit/${id}`,
      },
      text: 'Adresse',
    });
  });

  it('says what the teasers of a page show', async () => {
    const live = {
      id: 'x1',
      url: '/a/eins',
      published: { title: 'Eins [neu]' },
    };
    const blocks = [
      text('Willkommen'),
      { __typename: 'TeaserGridBlock', title: 'Oben' },
      { __typename: 'TeaserListBlock', title: 'Leer' },
      { __typename: 'TeaserSlotsBlock', title: null },
      { __typename: 'FlexBlock', blocks: [] },
    ];
    const teasers = [
      { __typename: 'RichTextBlock' },
      {
        __typename: 'TeaserGridBlock',
        teasers: [
          { __typename: 'ArticleTeaser', title: null, article: live },
          {
            __typename: 'ArticleTeaser',
            title: 'Eigener Titel',
            article: live,
          },
          null,
          { __typename: 'ArticleTeaser', title: ' ', article: null },
        ],
      },
      { __typename: 'TeaserListBlock', teasers: [] },
      {
        __typename: 'TeaserSlotsBlock',
        teasers: [
          {
            __typename: 'PageTeaser',
            title: null,
            page: {
              id: 'p1',
              url: 'https://example.ch/abo',
              published: { title: 'Abo' },
            },
          },
          {
            __typename: 'EventTeaser',
            title: null,
            event: { id: 'e1', url: '/event/e1', name: 'Podium' },
          },
          {
            __typename: 'CustomTeaser',
            title: 'Werbung',
            contentUrl: 'https://shop.example.com/',
          },
          {
            __typename: 'ArticleTeaser',
            title: null,
            article: { id: 'x2', url: '/a/zwei', published: null },
          },
        ],
      },
      {
        __typename: 'FlexBlock',
        blocks: [
          {
            block: {
              __typename: 'TeaserGridFlexBlock',
              flexTeasers: [
                {
                  teaser: {
                    __typename: 'ArticleTeaser',
                    title: null,
                    article: live,
                  },
                },
                { teaser: null },
              ],
            },
          },
        ],
      },
    ];
    const { result } = await ask(
      { id: `page:${id}` },
      {
        FetchPage: {
          page: page({
            published: { id: 'r1', title: 'Home', blocks, teasers },
          }),
        },
      }
    );

    expect(result.metadata['teasers']).toBe(
      [
        'block 1:',
        '- [Eins \\[neu\\]](https://example.ch/a/eins) (article:x1)',
        '- [Eigener Titel](https://example.ch/a/eins) (article:x1)',
        'block 3:',
        '- [Abo](https://example.ch/abo) (page:p1)',
        '- [Podium](https://example.ch/event/e1) (event:e1)',
        '- [Werbung](https://shop.example.com/)',
        '- (not published) (article:x2)',
        'block 4:',
        '- [Eins \\[neu\\]](https://example.ch/a/eins) (article:x1)',
      ].join('\n')
    );
  });

  it('shows at most 60 teasers and says how many more there are', async () => {
    const teasers = [
      {
        __typename: 'TeaserListBlock',
        teasers: Array.from({ length: 75 }, (_, index) => ({
          __typename: 'CustomTeaser',
          title: `Teaser ${index + 1}`,
        })),
      },
    ];
    const { result } = await ask(
      { id: `page:${id}` },
      {
        FetchPage: {
          page: page({
            published: {
              id: 'r1',
              title: 'Home',
              blocks: [{ __typename: 'TeaserListBlock' }],
              teasers,
            },
          }),
        },
      }
    );
    const lines = result.metadata['teasers'].split('\n');

    expect(lines).toHaveLength(62);
    expect(lines[60]).toBe('- Teaser 60');
    expect(lines[61]).toBe('… and 15 more');
  });

  it('looks for a page if there is no article of that name', async () => {
    const { result, asked } = await ask(
      { id: 'impressum' },
      { FetchArticle: { article: null }, FetchPage: { page: page() } }
    );

    expect(asked.map(({ name }) => name)).toEqual([
      'FetchArticle',
      'FetchPage',
    ]);
    expect(result.id).toBe(`page:${id}`);
  });

  it.each([`article:${id}`, 'article:nothing', 'event:nothing'])(
    'says how to find it if there is none: %s',
    async value => {
      await expect(
        ask(
          { id: value },
          { FetchArticle: { article: null }, FetchEvent: { event: null } }
        )
      ).rejects.toThrow(/search/);
    }
  );

  it('says what an id looks like', async () => {
    await expect(ask({ id: 'subscription:1' }, {})).rejects.toThrow(
      /article:…/
    );
    await expect(
      ask({ id: 'https://elsewhere.example/a/x' }, {})
    ).rejects.toThrow(/not.*link.*https:\/\/example\.ch/);
  });

  it('splits a long text at a paragraph', async () => {
    const blocks = Array.from({ length: 40 }, () =>
      text('Wort '.repeat(400).trim())
    );
    const answers = {
      FetchArticle: {
        article: article({
          published: revision('r1', {
            blocks,
          }),
        }),
      },
    };
    const first = (await ask({ id: `article:${id}` }, answers)).result;
    const second = (await ask({ id: `article:${id}`, part: 2 }, answers))
      .result;
    const third = (await ask({ id: `article:${id}`, part: 3 }, answers)).result;
    const last = (await ask({ id: `article:${id}`, part: 4 }, answers)).result;

    expect(first.text.length).toBeLessThanOrEqual(25_000);
    expect(
      [first, second, third, last].map(({ text }) => text).join('\n\n')
    ).toBe(renderBlocks(blocks));
    expect(first.note).toMatch(/part 1 of 4.*part: 2/);
    expect(second.note).toMatch(/part 2 of 4/);
    expect(last.note).toMatch(/part 4 of 4/);
    await expect(
      ask({ id: `article:${id}`, part: 5 }, answers)
    ).rejects.toThrow(/4 parts/);
  });

  it('does not convert a long text again for its next part', async () => {
    const blocks = [
      {
        __typename: 'RichTextBlock',
        richText: {
          type: 'doc',
          content: Array.from({ length: 900 }, (_, n) => ({
            type: 'paragraph',
            content: [
              { type: 'text', text: `Absatz ${n} aus dem Liveticker.` },
            ],
          })),
        },
      },
    ];
    const answers = {
      FetchArticle: {
        article: article({ published: revision('r1', { blocks }) }),
      },
    };
    const first = (await ask({ id: `article:${id}` }, answers)).result;
    const entered = vi.spyOn(vm.Script.prototype, 'runInContext');

    try {
      const second = (await ask({ id: `article:${id}`, part: 2 }, answers))
        .result;

      expect(entered).not.toHaveBeenCalled();
      expect(second.note).toMatch(/part 2 of 2/);
      expect(`${first.text}\n\n${second.text}`).toBe(renderBlocks(blocks));
    } finally {
      entered.mockRestore();
    }
  }, 60_000);

  it('gives no revision with a part of a text, so that nobody saves it as the whole', async () => {
    const long = (count: number) => ({
      FetchArticle: {
        article: article({
          latest: revision('r2', {
            blocks: Array.from({ length: count }, () =>
              text('Wort '.repeat(400).trim())
            ),
          }),
        }),
      },
    });
    const read = async (count: number) =>
      (await ask({ id: `article:${id}`, version: 'draft' }, long(count)))
        .result;
    const whole = await read(1);
    const part = await read(40);

    expect(whole.metadata).toHaveProperty('revision', 'r2');
    expect(part.metadata).not.toHaveProperty('revision');
    expect(part.metadata).toHaveProperty('edit_url');
    expect(part.note).toMatch(/change it with `edits`/);
  });

  it('makes parts that fit into the answer limit of the server', async () => {
    const blocks = Array.from({ length: 40 }, () =>
      text('Wort '.repeat(400).trim())
    );
    const answers = {
      FetchArticle: {
        article: article({ published: revision('r1', { blocks }) }),
      },
    };
    const read = async (part: number, maxBytes = 12_000) =>
      (
        await ask({ id: `article:${id}`, part }, answers, {
          permissions: ALL,
          maxBytes,
        })
      ).result;
    const first = await read(1);
    const count = Number(first.note?.match(/of (\d+)/)?.[1]);
    const parts = [first];

    while (parts.length < count) {
      parts.push(await read(parts.length + 1));
    }

    expect(count).toBeGreaterThan(7);
    for (const part of parts) {
      expect(Buffer.byteLength(JSON.stringify(part))).toBeLessThanOrEqual(
        12_000
      );
    }
    expect(parts.map(({ text }) => text).join('\n\n')).toBe(
      renderBlocks(blocks)
    );
  });

  it('splits a text that fits a part but not the answer limit, without its revision', async () => {
    const answers = {
      FetchArticle: {
        article: article({
          published: revision('r1', {
            blocks: Array.from({ length: 5 }, () =>
              text('Wort '.repeat(400).trim())
            ),
          }),
        }),
      },
    };
    const whole = await ask({ id: `article:${id}` }, answers);
    const small = await ask({ id: `article:${id}` }, answers, {
      permissions: ALL,
      maxBytes: 8_000,
    });

    expect(whole.result.metadata).toHaveProperty('revision', 'r1');
    expect(small.result.note).toMatch(/part 1 of [2-9]/);
    expect(small.result.metadata).not.toHaveProperty('revision');
  });

  it('reads an article that has no text yet', async () => {
    const { result } = await ask(
      { id: `article:${id}`, version: 'draft' },
      {
        FetchArticle: {
          article: article({ latest: revision('r2', { blocks: [] }) }),
        },
      }
    );

    expect(result).toMatchObject({
      id: `article:${id}`,
      text: '',
      metadata: { revision: 'r2' },
    });
  });

  it('says that another version is planned', async () => {
    const pending = { id: 'r9', publishedAt: '2027-03-01T07:00:00.000Z' };
    const { result } = await ask(
      { id: `article:${id}`, version: 'draft' },
      {
        FetchArticle: {
          article: article({ pending, latest: revision('r2') }),
        },
      }
    );
    const planned = await ask(
      { id: `article:${id}`, version: 'draft' },
      {
        FetchArticle: {
          article: article({
            pending: { ...pending, id: 'r2' },
            latest: revision('r2', { publishedAt: pending.publishedAt }),
          }),
        },
      }
    );

    expect(result.note).toMatch(/planned for 2027-03-01T08:00\+01:00/);
    expect(planned.result.note ?? '').not.toMatch(/planned for/);
  });

  it('splits a paragraph that is too long on its own', async () => {
    const words = 'Wort '.repeat(12_000).trim();
    const answers = {
      FetchArticle: {
        article: article({
          published: revision('r1', { blocks: [text(words)] }),
        }),
      },
    };
    const parts = await Promise.all(
      [1, 2, 3].map(
        async part =>
          (await ask({ id: `article:${id}`, part }, answers)).result.text
      )
    );

    expect(parts.join(' ')).toBe(words);
  });

  it.each([
    ['Cyrillic', 'Слово '],
    ['quotes', '"Ja" '],
    ['emoji', '👩‍🚀 '],
  ])('makes parts that fit into an answer: %s', async (_, word) => {
    const words = word.repeat(15_000).trim();
    const answers = {
      FetchArticle: {
        article: article({
          published: revision('r1', { blocks: [text(words)] }),
        }),
      },
    };
    const read = async (part: number) =>
      (await ask({ id: `article:${id}`, part }, answers)).result;
    const first = await read(1);
    const parts = [first];

    for (
      let count = Number(first.note?.match(/of (\d+)/)?.[1]);
      parts.length < count;
    ) {
      parts.push(await read(parts.length + 1));
    }

    for (const part of parts) {
      expect(Buffer.byteLength(JSON.stringify(part))).toBeLessThan(32_000);
    }

    expect(parts.map(({ text }) => text).join(' ')).toBe(words);
  });

  it('reads an event', async () => {
    const { result } = await ask(
      { id: `event:${id}` },
      {
        FetchEvent: {
          event: {
            id,
            url: 'https://example.ch/event/e1',
            name: 'Konzert',
            lead: 'Mit Pause',
            location: 'Stadthalle',
            status: 'Scheduled',
            startsAt: '2026-12-20T18:00:00Z',
            endsAt: '2026-12-20T21:00:00Z',
            description: text('Programm').richText,
            tags: [{ id: 't', tag: 'Musik' }],
          },
        },
      }
    );

    expect(result).toEqual({
      id: `event:${id}`,
      title: 'Konzert',
      url: 'https://example.ch/event/e1',
      metadata: {
        status: 'Scheduled',
        starts_at: '2026-12-20T19:00+01:00',
        ends_at: '2026-12-20T22:00+01:00',
        location: 'Stadthalle',
        lead: 'Mit Pause',
        tags: 'Musik',
        edit_url: `https://editor.example.ch/events/edit/${id}`,
      },
      text: 'Programm',
    });
  });

  it('reads an author with the newest articles', async () => {
    const { result, asked } = await ask(
      { id: 'https://example.ch/author/anna-muster' },
      {
        FetchAuthor: {
          author: {
            id: 'a1',
            url: 'https://example.ch/author/anna-muster',
            name: 'Anna Muster',
            jobTitle: 'Redaktorin',
            bio: text('Schreibt.').richText,
            links: [
              { title: 'Mastodon', url: 'https://m.example/@anna' },
              {
                title:
                  'x](https://evil.example) ![p](https://evil.example/p.png',
                url: 'javascript:alert(1)',
              },
            ],
            tags: [],
          },
        },
        NewestArticles: {
          articles: {
            totalCount: 31,
            nodes: [
              {
                id: 'x1',
                url: 'https://example.ch/a/x1',
                published: {
                  title: 'Budget',
                  publishedAt: '2026-11-03T13:05:00Z',
                },
              },
            ],
          },
        },
      }
    );

    expect(asked[0]).toEqual({
      name: 'FetchAuthor',
      variables: { slug: 'anna-muster' },
    });
    expect(asked[1].variables).toEqual({
      filter: { authors: ['a1'], published: true, includeHidden: true },
    });
    expect(result.text).toBe(
      [
        'Schreibt.',
        '[Mastodon](https://m.example/@anna)\nx\\](https://evil.example) !\\[p\\](https://evil.example/p.png',
        'Newest of 31 articles:',
        '- 2026-11-03 [Budget](https://example.ch/a/x1) (article:x1)\nAll of them: call search with {"query":"","author":"author:a1"}.',
      ].join('\n\n')
    );
    expect(result.metadata).toMatchObject({ job_title: 'Redaktorin' });
  });

  it.each([
    [`tag:${id}`, { id }],
    ['https://example.ch/a/tag/Politik', { tag: 'Politik', type: 'Article' }],
  ])('reads a tag with the newest articles: %s', async (value, variables) => {
    const { result, asked } = await ask(
      { id: value },
      {
        FetchTag: {
          tag: {
            id,
            url: 'https://example.ch/a/tag/Politik',
            tag: 'Politik',
            type: 'Article',
            main: true,
            description: null,
          },
        },
        NewestArticles: { articles: { totalCount: 0, nodes: [] } },
      }
    );

    expect(asked[0]).toEqual({ name: 'FetchTag', variables });
    expect(result).toMatchObject({
      id: `tag:${id}`,
      title: 'Politik',
      text: 'No articles yet.',
    });
  });

  it('says how to list all articles of a tag', async () => {
    const { result } = await ask(
      { id: `tag:${id}` },
      {
        FetchTag: {
          tag: {
            id,
            url: null,
            tag: 'Politik',
            type: 'Article',
            description: null,
          },
        },
        NewestArticles: {
          articles: {
            totalCount: 57,
            nodes: [
              {
                id: 'x1',
                url: null,
                published: {
                  title: 'Budget',
                  publishedAt: '2026-11-03T13:05:00Z',
                },
              },
            ],
          },
        },
      }
    );

    expect(result.text).toMatch(
      new RegExp(
        `\\nAll of them: call search with \\{"query":"","tag":"tag:${id}"\\}\\.$`
      )
    );
  });
});

describe('fetch and images', () => {
  const image = {
    id: 'i1',
    title: 'Rathaus',
    description: 'Fassade im Winter',
    filename: 'dsc_1.jpg',
    source: 'Anna Muster',
    license: 'CC BY',
    link: null,
    width: 1600,
    height: 900,
    tags: ['Zürich'],
    url: 'https://media.example.ch/i1',
    createdAt: '2026-11-03T12:00:00Z',
  };

  it('reads one of the library', async () => {
    const { result, asked } = await ask(
      { id: 'image:clx4k2p1c0000qzrmn831i7r1' },
      { FetchImage: { image } },
      { permissions: ['CAN_GET_IMAGE'], mayWrite: true }
    );

    expect(asked).toEqual([
      { name: 'FetchImage', variables: { id: 'clx4k2p1c0000qzrmn831i7r1' } },
    ]);
    expect(result).toEqual({
      id: 'image:i1',
      title: 'Rathaus',
      url: 'https://editor.example.ch/images/edit/i1',
      metadata: {
        credit: 'Anna Muster',
        license: 'CC BY',
        size: '1600 × 900',
        tags: 'Zürich',
        uploaded_at: '2026-11-03T13:00+01:00',
        file: 'https://media.example.ch/i1',
      },
      text: 'Fassade im Winter',
    });
  });

  it('says if it is not there', async () => {
    await expect(
      ask(
        { id: 'image:clx4k2p1c0000qzrmn831i7r1' },
        { FetchImage: {} },
        { permissions: ['CAN_GET_IMAGE'] }
      )
    ).rejects.toThrow(/no image/);
  });

  it('needs the permission', async () => {
    await expect(
      ask(
        { id: 'image:clx4k2p1c0000qzrmn831i7r1' },
        { FetchImage: { image } },
        { permissions: [] }
      )
    ).rejects.toThrow(/may not see.*images/);
  });

  it('names those of an article', async () => {
    const { result } = await ask(
      { id: `article:${id}` },
      {
        FetchArticle: {
          article: article({
            published: revision('r1', {
              image,
              blocks: [
                text('Absatz'),
                {
                  __typename: 'ImageBlock',
                  caption: null,
                  imageID: 'i2',
                  image: { id: 'i2', title: null, filename: 'saal.jpg' },
                },
                { __typename: 'ImageBlock', caption: 'leer', imageID: null },
                {
                  __typename: 'QuoteBlock',
                  quote: 'Ja',
                  image: { id: 'i3', title: 'Porträt', source: 'Beat' },
                },
              ],
            }),
          }),
        },
      }
    );

    expect(result.metadata).toMatchObject({
      image: 'Rathaus – Credit: Anna Muster (image:i1)',
      images:
        'block 1: saal.jpg (image:i2); block 3: Porträt – Credit: Beat (image:i3)',
    });
  });
});
