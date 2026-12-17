import { saveDraft, SaveDraftInput } from './save-draft';
import { fakeContext } from './testing';

const id = 'clx4k2p1c0000qzrmn831i7rn';

const text = (words: string) => ({
  __typename: 'RichTextBlock',
  richText: {
    type: 'doc',
    content: [{ type: 'paragraph', content: [{ type: 'text', text: words }] }],
  },
});

const richText = (words: string) => ({
  content: { richText: { richText: text(words).richText } },
});

const titleBlock = {
  __typename: 'TitleBlock',
  disabled: false,
  blockStyle: 's1',
  blockStyleName: 'Gross',
  timing: null,
  preTitle: 'Politik',
  title: 'Budget',
  lead: 'Lead',
};

const article = (overrides = {}) => ({
  id,
  url: 'https://example.ch/a/budget',
  published: { id: 'r1' },
  latest: {
    id: 'r2',
    title: 'Budget',
    seoTitle: 'Budget',
    preTitle: 'Politik',
    lead: 'Lead',
    createdAt: '2026-12-01T12:00:00Z',
    publishedAt: null,
    authors: [{ role: 'Fotos', author: { id: 'a1', name: 'Anna Muster' } }],
    blocks: [
      titleBlock,
      text('Erster Absatz.'),
      { __typename: 'ImageBlock', caption: 'Rathaus' },
      text('Zweiter Absatz.'),
    ],
    ...overrides,
  },
});

const ALL = [
  'CAN_PREVIEW',
  'CAN_GET_ARTICLE',
  'CAN_CREATE_ARTICLE',
  'CAN_PUBLISH_ARTICLE',
  'CAN_GET_PAGE',
  'CAN_CREATE_PAGE',
  'CAN_PUBLISH_PAGE',
];

const saved = {
  patchArticle: { id, latest: { id: 'r3', title: 'Budget' } },
  createArticle: { id: 'new1', latest: { id: 'r1', title: 'Neu' } },
  patchPage: { id, latest: { id: 'r3', title: 'Impressum' } },
  createPage: { id: 'new2', latest: { id: 'r1', title: 'Neu' } },
};

const save = async (
  input: SaveDraftInput,
  answers: Parameters<typeof fakeContext>[0] = {},
  permissions = ALL
) => {
  const context = fakeContext(
    {
      FetchArticle: { article: article() },
      SlugTaken: { articleOfSlug: null },
      PatchArticle: { patchArticle: saved.patchArticle },
      CreateArticle: { createArticle: saved.createArticle },
      PatchPage: { patchPage: saved.patchPage },
      CreatePage: { createPage: saved.createPage },
      ...answers,
    },
    { permissions }
  );
  const result = await saveDraft.run(input, context);

  return {
    result,
    asked: context.asked.map(({ name }) => name),
    sent: context.asked.at(-1)?.variables as Record<string, any>,
  };
};

describe('save_draft of an existing article', () => {
  it('changes only the words asked for', async () => {
    const { result, sent, asked } = await save({
      id: `article:${id}`,
      edits: [{ find: 'Zweiter', replace: 'Letzter' }],
    });

    expect(asked).toEqual(['FetchArticle', 'PatchArticle']);
    expect(sent).toEqual({
      id,
      baseRevisionId: 'r2',
      blockPatch: [
        { keep: 0 },
        { keep: 1 },
        { keep: 2 },
        richText('Letzter Absatz.'),
      ],
    });
    expect(result).toEqual({
      id: `article:${id}`,
      title: 'Budget',
      url: `https://editor.example.ch/articles/edit/${id}`,
      revision: 'r3',
      next: expect.stringMatching(/draft.*publishArticle/s),
    });
  });

  it('replaces the whole text', async () => {
    const { sent } = await save({
      id: `article:${id}`,
      revision: 'r2',
      text: '[[block 0: title – Politik – Budget – Lead]]\n\nNeu.\n\n[[block 2]]',
    });

    expect(sent.blockPatch).toEqual([
      { keep: 0 },
      richText('Neu.'),
      { keep: 2 },
    ]);
  });

  it.each([
    [undefined, /revision.*fetch.*draft/],
    ['r1', /r2.*r1|newest.*fetch.*draft/],
  ])(
    'refuses a whole text that does not start from the newest version: %s',
    async (revision, message) => {
      await expect(
        save({ id: `article:${id}`, revision, text: 'Neu.' })
      ).rejects.toThrow(message);
    }
  );

  it('says which block the text leaves out', async () => {
    await expect(
      save({ id: `article:${id}`, revision: 'r2', text: 'Neu.' })
    ).rejects.toThrow(/leaves out \[\[block 2/);
  });

  it.each([
    ['', 'Neu.\n\n[[block 2]]'],
    [' and the title written as a heading', '# Budget\n\nNeu.\n\n[[block 2]]'],
  ])('keeps the title block if the text has none%s', async (_, text) => {
    const { sent } = await save({ id: `article:${id}`, revision: 'r2', text });

    expect(sent.blockPatch).toEqual([
      { keep: 0 },
      richText('Neu.'),
      { keep: 2 },
    ]);
  });

  it('knows the new title as a heading too', async () => {
    const { sent } = await save({
      id: `article:${id}`,
      revision: 'r2',
      title: 'Budget 2027',
      text: '# Budget 2027\n\nNeu.\n\n[[block 2]]',
    });

    expect(sent.blockPatch).toEqual([
      { content: { title: expect.objectContaining({ title: 'Budget 2027' }) } },
      richText('Neu.'),
      { keep: 2 },
    ]);
  });

  it('changes title and lead where readers see them and where teasers take them from', async () => {
    const { sent } = await save({
      id: `article:${id}`,
      title: 'Budget 2027',
      lead: 'Neuer Lead',
    });

    expect(sent).toEqual({
      id,
      baseRevisionId: 'r2',
      title: 'Budget 2027',
      seoTitle: 'Budget 2027',
      lead: 'Neuer Lead',
      blockPatch: [
        {
          content: {
            title: {
              disabled: false,
              blockStyle: 's1',
              blockStyleName: 'Gross',
              timing: null,
              preTitle: 'Politik',
              title: 'Budget 2027',
              lead: 'Neuer Lead',
            },
          },
        },
        { keep: 1 },
        { keep: 2 },
        { keep: 3 },
      ],
    });
  });

  it('keeps a title that was written for teasers, and says so', async () => {
    const { sent, result } = await save(
      { id: `article:${id}`, title: 'Budget 2027' },
      {
        FetchArticle: {
          article: article({ title: 'Teaser', seoTitle: 'Google' }),
        },
      }
    );

    expect(sent).not.toHaveProperty('title');
    expect(sent).not.toHaveProperty('seoTitle');
    expect(sent.blockPatch[0].content.title.title).toBe('Budget 2027');
    expect(result.note).toMatch(/teasers.*"Teaser".*kept/i);
  });

  it('changes title and text in one go', async () => {
    const { sent } = await save({
      id: `article:${id}`,
      title: 'Budget 2027',
      edits: [{ find: 'Erster', replace: 'Neuer' }],
    });

    expect(sent.blockPatch).toEqual([
      { content: { title: expect.objectContaining({ title: 'Budget 2027' }) } },
      richText('Neuer Absatz.'),
      { keep: 2 },
      { keep: 3 },
    ]);
  });

  it('sets only the fields of an article without a title block', async () => {
    const { sent } = await save(
      { id: `article:${id}`, title: 'Budget 2027' },
      {
        FetchArticle: {
          article: article({ title: 'Teaser', blocks: [text('Absatz')] }),
        },
      }
    );

    expect(sent).toEqual({
      id,
      baseRevisionId: 'r2',
      title: 'Budget 2027',
    });
  });

  it('keeps the role of authors that stay', async () => {
    const { sent } = await save(
      { id: `article:${id}`, authors: ['Anna Muster', 'Beat Keller'] },
      {
        FindAuthor: ({ filter }: any) => ({
          authors: {
            nodes: [
              filter.name === 'Anna Muster' ?
                { id: 'a1', name: 'Anna Muster' }
              : { id: 'a2', name: 'Beat Keller' },
            ],
          },
        }),
      }
    );

    expect(sent).toEqual({
      id,
      baseRevisionId: 'r2',
      authors: [{ authorId: 'a1', role: 'Fotos' }, { authorId: 'a2' }],
    });
  });

  it.each<[Partial<SaveDraftInput>, RegExp]>([
    [{}, /nothing to change/i],
    [{ edits: [] }, /nothing to change/i],
    [{ edits: [{ find: 'Erster', replace: 'Erster' }] }, /nothing.*change/i],
    [{ tags: ['Politik'] }, /tags.*live.*patchArticle/i],
    [
      { text: 'x', revision: 'r2', edits: [{ find: 'a', replace: 'b' }] },
      /either `text` or `edits`/,
    ],
  ])('refuses %o', async (input, message) => {
    await expect(save({ id: `article:${id}`, ...input })).rejects.toThrow(
      message
    );
  });

  it.each([['CAN_PREVIEW'], ['CAN_GET_ARTICLE'], ['CAN_CREATE_ARTICLE']])(
    'needs the permission %s',
    async missing => {
      await expect(
        save(
          { id: `article:${id}`, title: 'x' },
          {},
          ALL.filter(permission => permission !== missing)
        )
      ).rejects.toThrow(/may not change articles/);
    }
  );

  it('says if the person may not publish', async () => {
    const { result } = await save(
      { id: `article:${id}`, title: 'x' },
      {},
      ALL.filter(permission => permission !== 'CAN_PUBLISH_ARTICLE')
    );

    expect(result.next).toMatch(/may not publish/);
    expect(result.next).not.toMatch(/publishArticle/);
  });

  it('suggests the date of the first publication for what is online', async () => {
    const { result } = await save(
      { id: `article:${id}`, title: 'x' },
      {
        FetchArticle: {
          article: {
            ...article(),
            published: { id: 'r1', publishedAt: '2026-11-03T08:00:00.000Z' },
          },
        },
      }
    );

    expect(result.next).toContain('publishedAt: "2026-11-03T08:00:00.000Z"');
    expect(result.next).toMatch(/keeps its date/);
  });

  it('suggests now for what is not online yet', async () => {
    for (const published of [
      null,
      { id: 'r1', publishedAt: '2026-12-24T08:00:00.000Z' },
    ]) {
      const { result } = await save(
        { id: `article:${id}`, title: 'x' },
        { FetchArticle: { article: { ...article(), published } } }
      );

      expect(result.next).toContain('publishedAt: "2026-12-17T12:00:00.000Z"');
      expect(result.next).not.toMatch(/keeps its date/);
    }
  });

  it.each([
    ['is not online yet', null],
    ['is online', { id: 'r1', publishedAt: '2026-11-03T08:00:00.000Z' }],
  ])(
    'keeps the date an article that %s is planned for, and says that the planned version is the old one',
    async (_, published) => {
      const { result } = await save(
        { id: `article:${id}`, title: 'x' },
        {
          FetchArticle: {
            article: {
              ...article(),
              published,
              pending: { id: 'r2', publishedAt: '2027-03-01T07:00:00.000Z' },
            },
          },
        }
      );

      expect(result.note).toMatch(
        /2027-03-01T08:00\+01:00.*without this change/
      );
      expect(result.next).toContain('publishedAt: "2027-03-01T07:00:00.000Z"');
      expect(result.next).toMatch(/stays planned for that time/);
    }
  );

  it('keeps a heading like the title if the stored text starts with it too', async () => {
    const heading = {
      type: 'heading',
      attrs: { level: 2 },
      content: [{ type: 'text', text: 'Budget' }],
    };
    const stored = {
      __typename: 'RichTextBlock',
      richText: {
        type: 'doc',
        content: [heading, ...text('Erster Absatz.').richText.content],
      },
    };
    const { sent } = await save(
      {
        id: `article:${id}`,
        revision: 'r2',
        text: '## Budget\n\nErster Absatz.\n\nNeu.',
      },
      { FetchArticle: { article: article({ blocks: [stored] }) } }
    );

    expect(sent.blockPatch[0].content.richText.richText.content).toEqual([
      heading,
      ...text('Erster Absatz.').richText.content,
      ...text('Neu.').richText.content,
    ]);
  });

  it('says if a colour was lost', async () => {
    const { result } = await save(
      {
        id: `article:${id}`,
        edits: [{ find: 'Absatz.', replace: 'Satz.' }],
      },
      {
        FetchArticle: {
          article: article({
            blocks: [
              {
                __typename: 'RichTextBlock',
                richText: {
                  type: 'doc',
                  content: [
                    {
                      type: 'paragraph',
                      content: [
                        {
                          type: 'text',
                          text: 'Absatz.',
                          marks: [
                            { type: 'textStyle', attrs: { color: 'red' } },
                          ],
                        },
                      ],
                    },
                  ],
                },
              },
            ],
          }),
        },
      }
    );

    expect(result.note).toMatch(/colour|alignment/);
  });

  it('reads pages, too', async () => {
    const { sent, result, asked } = await save(
      { id: `page:${id}`, title: 'Über uns', lead: 'Wir' },
      {
        FetchPage: {
          page: {
            id,
            published: null,
            latest: {
              id: 'r2',
              title: 'Impressum',
              seoTitle: null,
              description: null,
              blocks: [text('Adresse')],
            },
          },
        },
      }
    );

    expect(asked).toEqual(['FetchPage', 'PatchPage']);
    expect(sent).toEqual({
      id,
      baseRevisionId: 'r2',
      title: 'Über uns',
      description: 'Wir',
    });
    expect(result).toMatchObject({
      id: `page:${id}`,
      url: `https://editor.example.ch/pages/edit/${id}`,
      next: expect.stringMatching(/publishPage/),
    });
  });

  it.each([
    [{ authors: ['Anna'] }, /authors/],
    [{ pre_title: 'x' }, /pre_title/],
  ])('refuses for a page what it does not have: %o', async (input, message) => {
    await expect(save({ id: `page:${id}`, ...input })).rejects.toThrow(message);
  });

  it.each(['event:x', 'https://elsewhere.example/a/x'])(
    'refuses to save %s',
    async value => {
      await expect(save({ id: value, title: 'x' })).rejects.toThrow(
        /article.*page/
      );
    }
  );

  it('says if there is no such article', async () => {
    await expect(
      save(
        { id: `article:${id}`, title: 'x' },
        { FetchArticle: { article: null } }
      )
    ).rejects.toThrow(/no article.*search/i);
  });
});

describe('save_draft of a new article', () => {
  const people = {
    FindAuthor: { authors: { nodes: [{ id: 'a1', name: 'Anna Muster' }] } },
    FindTag: { tags: { nodes: [{ id: 't1', tag: 'Politik' }] } },
  };

  it('writes title block, text and what teasers need', async () => {
    const { sent, result, asked } = await save(
      {
        title: 'Zürich spart',
        lead: 'Der Lead',
        pre_title: 'Budget',
        text: '# Zürich spart\n\nErster Absatz.',
        authors: ['Anna Muster'],
        tags: ['Politik'],
      },
      people
    );

    expect(asked).toEqual([
      'FindAuthor',
      'FindTag',
      'SlugTaken',
      'CreateArticle',
    ]);
    expect(sent).toEqual({
      title: 'Zürich spart',
      seoTitle: 'Zürich spart',
      lead: 'Der Lead',
      preTitle: 'Budget',
      slug: 'zuerich-spart',
      authors: [{ authorId: 'a1' }],
      tagIds: ['t1'],
      blocks: [
        {
          title: {
            title: 'Zürich spart',
            lead: 'Der Lead',
            preTitle: 'Budget',
          },
        },
        richText('Erster Absatz.').content,
      ],
    });
    expect(result).toMatchObject({
      id: 'article:new1',
      url: 'https://editor.example.ch/articles/edit/new1',
      revision: 'r1',
    });
  });

  it('keeps a first heading that is not the title', async () => {
    const { sent } = await save({ title: 'Titel', text: '# Anderes\n\nText' });

    expect(sent.blocks[1].richText.richText.content[0]).toMatchObject({
      type: 'heading',
    });
  });

  it('takes a free address', async () => {
    const { sent } = await save(
      { title: 'Titel', text: 'Text' },
      {
        SlugTaken: ({ slug }: any) => ({
          articleOfSlug:
            ['titel', 'titel-2'].includes(slug) ? { id: 'x' } : null,
        }),
      }
    );

    expect(sent.slug).toBe('titel-3');
  });

  it('hints at what is missing', async () => {
    const { result } = await save({ title: 'Titel', text: 'Text' });

    expect(result.note).toMatch(/no author/i);
  });

  it('writes a page', async () => {
    const { sent, asked } = await save({
      type: 'page',
      title: 'Über uns',
      lead: 'Wir',
      text: 'Text',
    });

    expect(asked).toEqual(['SlugTaken', 'CreatePage']);
    expect(sent).toEqual({
      title: 'Über uns',
      seoTitle: 'Über uns',
      description: 'Wir',
      slug: 'ueber-uns',
      tagIds: [],
      blocks: [
        { title: { title: 'Über uns', lead: 'Wir' } },
        richText('Text').content,
      ],
    });
  });

  it.each<[SaveDraftInput, RegExp]>([
    [{ text: 'Text' }, /title/],
    [{ title: 'Titel' }, /text/],
    [{ title: 'Titel', text: 'x', revision: 'r1' }, /`id`/],
    [{ title: 'Titel', edits: [{ find: 'a', replace: 'b' }] }, /`id`/],
    [{ title: 'Titel', text: '[[block 3: image]]' }, /no block 3/],
  ])('refuses %o', async (input, message) => {
    await expect(save(input)).rejects.toThrow(message);
  });

  it('needs the permission to write', async () => {
    await expect(
      save({ title: 'T', text: 'x' }, {}, ['CAN_GET_ARTICLE', 'CAN_PREVIEW'])
    ).rejects.toThrow(/may not change articles/);
  });
});

describe('save_draft', () => {
  it('asks for facts, not for inventions', () => {
    expect(saveDraft.description).toMatch(/never invent/i);
  });
});
