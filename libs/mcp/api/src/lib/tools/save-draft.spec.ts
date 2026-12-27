import * as vm from 'node:vm';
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
  'CAN_GET_IMAGE',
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
      FetchPage: { page: { id, latest: { id: 'r2', title: 'x', blocks: [] } } },
      SlugTaken: { articleOfSlug: null },
      PatchArticle: { patchArticle: saved.patchArticle },
      CreateArticle: { createArticle: saved.createArticle },
      PatchPage: { patchPage: saved.patchPage },
      CreatePage: { createPage: saved.createPage },
      FindImage: ({ id }: any) => ({ image: { id } }),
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
      next: expect.stringMatching(
        new RegExp(`draft.*publish with id: "article:${id}"`, 's')
      ),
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
      ).rejects.toThrow(
        new RegExp(`may not change articles: their role lacks ${missing}\\.`)
      );
    }
  );

  it('says if the person may not publish', async () => {
    const { result } = await save(
      { id: `article:${id}`, title: 'x' },
      {},
      ALL.filter(permission => permission !== 'CAN_PUBLISH_ARTICLE')
    );

    expect(result.next).toMatch(/may not publish/);
    expect(result.next).not.toMatch(/publish with/);
  });

  it('says that the version that is planned is the one from before', async () => {
    const { result } = await save(
      { id: `article:${id}`, title: 'x' },
      {
        FetchArticle: {
          article: {
            ...article(),
            pending: { id: 'r2', publishedAt: '2027-03-01T07:00:00.000Z' },
          },
        },
      }
    );

    expect(result.note).toMatch(/2027-03-01T08:00\+01:00.*without this change/);
    expect(result.next).toMatch(/at: "2027-03-01 08:00".*stays planned/);
  });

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
      next: expect.stringMatching(/publish with id: "page:/),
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

  it('says what to do when the article was deleted in the meantime', async () => {
    await expect(
      save(
        { id: `article:${id}`, title: 'x' },
        { FetchArticle: { article: null } }
      )
    ).rejects.toThrow(
      /\(any more\).*if search does not find it either, it was deleted or never existed: tell the person and do not make it again/
    );
  });
});

const imageId = 'clx4k2p1c0000qzrmn831i7r1';
const otherImageId = 'clx4k2p1c0000qzrmn831i7r2';

const withImage = {
  __typename: 'ImageBlock',
  caption: 'Rathaus',
  imageID: otherImageId,
  linkUrl: 'https://example.ch',
};

describe('save_draft with images, quotes and videos', () => {
  it('puts an image, a quote and a video between the paragraphs', async () => {
    const { sent, asked } = await save({
      id: `article:${id}`,
      edits: [
        {
          find: 'Zweiter Absatz.',
          replace: `Zweiter Absatz.\n\n![Der Saal](image:${imageId})\n\n> Das reicht nicht.\n— Anna Muster\n\nhttps://youtu.be/dQw4w9WgXcQ`,
        },
      ],
    });

    expect(asked).toEqual(['FetchArticle', 'FindImage', 'PatchArticle']);
    expect(sent.blockPatch).toEqual([
      { keep: 0 },
      { keep: 1 },
      { keep: 2 },
      { keep: 3 },
      { content: { image: { imageID: imageId, caption: 'Der Saal' } } },
      {
        content: {
          quote: { quote: 'Das reicht nicht.', author: 'Anna Muster' },
        },
      },
      { content: { youTubeVideo: { videoID: 'dQw4w9WgXcQ' } } },
    ]);
  });

  it('writes a new article with an image of its own', async () => {
    const { sent, result } = await save(
      {
        title: 'Titel',
        text: `Text\n\n![](image:${imageId})`,
        image: `image:${imageId}`,
        authors: ['Anna Muster'],
      },
      {
        FindAuthor: { authors: { nodes: [{ id: 'a1', name: 'Anna Muster' }] } },
      }
    );

    expect(sent.imageID).toBe(imageId);
    expect(sent.blocks[2]).toEqual({ image: { imageID: imageId } });
    expect(result).not.toHaveProperty('note');
  });

  it.each(['article', 'page'] as const)(
    'changes the image of an existing %s',
    async type => {
      const { sent } = await save({ id: `${type}:${id}`, image: imageId });

      expect(sent).toEqual({ id, baseRevisionId: 'r2', imageID: imageId });
    }
  );

  it.each([
    [{ image: `image:${imageId}` }],
    [
      {
        edits: [{ find: 'Erster Absatz.', replace: `![](image:${imageId})` }],
      },
    ],
  ])('refuses an image that is not there: %o', async input => {
    await expect(
      save({ id: `article:${id}`, ...input }, { FindImage: {} })
    ).rejects.toThrow(/no image.*type: image/i);
  });

  it('does not take something else for an image', async () => {
    await expect(
      save({ id: `article:${id}`, image: 'https://elsewhere.example/a.jpg' })
    ).rejects.toThrow(/`image`.*image:….*upload_image/);
  });

  it('needs the permission to see images', async () => {
    await expect(
      save(
        { id: `article:${id}`, image: imageId },
        {},
        ALL.filter(permission => permission !== 'CAN_GET_IMAGE')
      )
    ).rejects.toThrow(/may not.*images/);
  });

  it('changes a caption and keeps the rest of the image', async () => {
    const { sent, asked } = await save(
      {
        id: `article:${id}`,
        edits: [{ find: 'Rathaus', replace: 'Das alte Rathaus' }],
      },
      { FetchArticle: { article: article({ blocks: [withImage] }) } }
    );

    expect(asked).toEqual(['FetchArticle', 'PatchArticle']);
    expect(sent.blockPatch).toEqual([
      {
        content: {
          image: {
            imageID: otherImageId,
            linkUrl: 'https://example.ch',
            caption: 'Das alte Rathaus',
          },
        },
      },
    ]);
  });

  it.each([
    ['[[block 2: image – Rathaus]]', ''],
    ['[[block 2]]', ''],
    ['[[block 2: image – Rathaus]]\n\nZweiter', 'Zweiter'],
  ])('takes a block away: %s', async (find, replace) => {
    const { sent } = await save({
      id: `article:${id}`,
      edits: [{ find, replace }],
    });

    expect(sent.blockPatch).toEqual([
      { keep: 0 },
      {
        content: {
          richText: {
            richText: {
              type: 'doc',
              content: ['Erster Absatz.', 'Zweiter Absatz.'].flatMap(
                words => text(words).richText.content
              ),
            },
          },
        },
      },
    ]);
  });

  it('says which blocks it took away', async () => {
    const { result } = await save({
      id: `article:${id}`,
      edits: [
        { find: '[[block 2: image – Rathaus]]\n\nZweiter', replace: 'Zweiter' },
      ],
    });

    expect(result.note).toContain('Removed [[block 2: image – Rathaus]].');
  });

  it.each([
    [
      'a box',
      [
        titleBlock,
        text('Erster Absatz.'),
        { __typename: 'ImageBlock', caption: 'Rathaus' },
        {
          ...text('Info: Die Abstimmung ist am Sonntag.'),
          blockStyleName: 'Infobox',
        },
        text('Letzter Absatz.'),
      ],
      '[[block 3]]',
      [{ keep: 0 }, { keep: 1 }, { keep: 2 }, { keep: 4 }],
    ],
    [
      'the text after a box',
      [
        titleBlock,
        { ...text('Info.'), blockStyleName: 'Infobox' },
        text('Letzter Absatz.'),
      ],
      '[[block 2]]',
      [{ keep: 0 }, { keep: 1 }],
    ],
  ])('takes away %s with its text', async (_, blocks, find, blockPatch) => {
    const { sent, result } = await save(
      { id: `article:${id}`, edits: [{ find, replace: '' }] },
      { FetchArticle: { article: article({ blocks }) } }
    );

    expect(sent.blockPatch).toEqual(blockPatch);
    expect(result.note).toMatch(/^Removed \[\[block \d: text/);
  });

  it('keeps a quote within the text when a word in it is corrected', async () => {
    const quoted = (words: string) => [
      { type: 'paragraph', content: [{ type: 'text', text: 'Davor.' }] },
      {
        type: 'blockquote',
        content: [
          { type: 'paragraph', content: [{ type: 'text', text: words }] },
        ],
      },
    ];
    const { sent } = await save(
      { id: `article:${id}`, edits: [{ find: 'gehört', replace: 'gehöre' }] },
      {
        FetchArticle: {
          article: article({
            blocks: [
              titleBlock,
              {
                __typename: 'RichTextBlock',
                richText: {
                  type: 'doc',
                  content: quoted('«Das Bad gehört allen.» — Ruth Frei'),
                },
              },
            ],
          }),
        },
      }
    );

    expect(sent.blockPatch).toEqual([
      { keep: 0 },
      {
        content: {
          richText: {
            richText: {
              type: 'doc',
              content: quoted('«Das Bad gehöre allen.» — Ruth Frei'),
            },
          },
        },
      },
    ]);
  });

  it('puts a video where one of several edits writes it', async () => {
    const { sent } = await save({
      id: `article:${id}`,
      edits: [
        { find: 'Erster', replace: 'Neuer' },
        {
          find: 'Zweiter Absatz.',
          replace: 'Zweiter Absatz.\n\nhttps://youtu.be/dQw4w9WgXcQ',
        },
        { find: 'Neuer', replace: 'Ganz neuer' },
      ],
    });

    expect(sent.blockPatch).toEqual([
      { keep: 0 },
      richText('Ganz neuer Absatz.'),
      { keep: 2 },
      { keep: 3 },
      { content: { youTubeVideo: { videoID: 'dQw4w9WgXcQ' } } },
    ]);
  });

  it('puts another image in the place of one', async () => {
    const { sent } = await save({
      id: `article:${id}`,
      edits: [
        {
          find: '[[block 2: image – Rathaus]]',
          replace: `![Saal](image:${imageId})`,
        },
      ],
    });

    expect(sent.blockPatch).toEqual([
      { keep: 0 },
      { keep: 1 },
      { content: { image: { imageID: imageId, caption: 'Saal' } } },
      { keep: 3 },
    ]);
  });

  it('never takes the title away', async () => {
    await expect(
      save({
        id: `article:${id}`,
        edits: [
          { find: '[[block 0: title – Politik – Budget – Lead]]', replace: '' },
        ],
      })
    ).rejects.toThrow(/title.*stay/i);
  });
});

describe('save_draft with tags for an existing article', () => {
  const tagged = {
    FetchArticle: {
      article: { ...article(), tags: [{ id: 't1', tag: 'Politik' }] },
    },
    FindTag: ({ filter }: any) => ({
      tags: {
        nodes: [
          filter.tag === 'Politik' ?
            { id: 't1', tag: 'Politik' }
          : { id: 't2', tag: 'Verkehr' },
        ],
      },
    }),
  };

  it('adds them to those it has, and says that they are visible at once', async () => {
    const { sent, result } = await save(
      { id: `article:${id}`, tags: ['Politik', 'Verkehr'] },
      tagged
    );

    expect(sent).toEqual({
      id,
      baseRevisionId: 'r2',
      tagIds: ['t1', 't2'],
    });
    expect(result.note).toMatch(/Verkehr.*at once/);
    expect(result.next).toMatch(/nothing to publish/i);
  });

  it('adds them together with other changes', async () => {
    const { sent, result } = await save(
      { id: `article:${id}`, title: 'Neu', tags: ['Verkehr'] },
      tagged
    );

    expect(sent).toMatchObject({ title: 'Neu', tagIds: ['t1', 't2'] });
    expect(result.next).toMatch(/publish with/);
  });

  it('refuses if it has them all, and says how to take one away', async () => {
    await expect(
      save({ id: `article:${id}`, tags: ['Politik'] }, tagged)
    ).rejects.toThrow(
      /has .*Politik.*already.*remove.*tagIds.*graphql_mutate patchArticle/
    );
    expect((saveDraft.inputSchema.properties as any).tags.description).toMatch(
      /remove.*graphql_mutate/
    );
  });
});

describe('save_draft with an id without its kind', () => {
  it('finds the article', async () => {
    const { asked, result } = await save({ id, title: 'x' });

    expect(asked).toEqual(['FetchArticle', 'PatchArticle']);
    expect(result.id).toBe(`article:${id}`);
  });

  it('finds the page', async () => {
    const { asked, result } = await save(
      { id, title: 'x' },
      {
        FetchArticle: { article: null },
        FetchPage: {
          page: { id, latest: { id: 'r2', title: 'y', blocks: [] } },
        },
      }
    );

    expect(asked).toEqual(['FetchArticle', 'FetchPage', 'PatchPage']);
    expect(result.id).toBe(`page:${id}`);
  });

  it('says if there is neither', async () => {
    await expect(
      save(
        { id, title: 'x' },
        { FetchArticle: { article: null }, FetchPage: { page: null } }
      )
    ).rejects.toThrow(/no article or page.*search/i);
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

    expect(result.note).toMatch(/no author.*no image/i);
  });

  it('says only what is missing', async () => {
    const { result } = await save(
      { title: 'Titel', text: 'Text', authors: ['Anna Muster'] },
      people
    );

    expect(result.note).toMatch(/no image/i);
    expect(result.note).not.toMatch(/author/i);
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
  it('offers everything it understands, and explains how to write it', () => {
    const properties = saveDraft.inputSchema.properties as Record<
      string,
      { description?: string }
    >;

    expect(Object.keys(properties).sort()).toEqual(
      [
        'authors',
        'edits',
        'id',
        'image',
        'lead',
        'pre_title',
        'revision',
        'tags',
        'text',
        'title',
        'type',
      ].sort()
    );
    expect(properties.text.description).toMatch(
      /!\[caption\]\(image:…\).*> .*— .*video/s
    );
    expect(properties.edits.description).toMatch(/\[\[block/);
    expect(properties.tags.description).toMatch(/added/i);
    expect(properties.image.description).toMatch(/teasers/);
    expect(saveDraft.documents.join()).toContain('query FindImage');
  });

  it('asks for facts, not for inventions', () => {
    expect(saveDraft.description).toMatch(/never invent/i);
  });

  it('says how to start from a template and that a partner article is imported, not copied', () => {
    expect(saveDraft.description).toMatch(
      /template.*articleTemplates.*gaps filled in.*tags/i
    );
    expect(saveDraft.description).toMatch(
      /partner medi.*importPeerArticle.*not copied/i
    );
  });
});

describe('save_draft of a long article', () => {
  const paragraphs = (words: string[]) => ({
    __typename: 'RichTextBlock',
    richText: {
      type: 'doc',
      content: words.map(text => ({
        type: 'paragraph',
        content: [{ type: 'text', text }],
      })),
    },
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('converts its stored text only once', async () => {
    const blocks = [
      titleBlock,
      paragraphs(
        Array.from({ length: 600 }, (_, n) => `Absatz ${n} im Ticker.`)
      ),
    ];
    const entered = vi.spyOn(vm.Script.prototype, 'runInContext');
    const { asked, sent } = await save(
      {
        id: `article:${id}`,
        edits: [{ find: 'Absatz 599 im', replace: 'Absatz 600 im' }],
      },
      { FetchArticle: { article: article({ blocks }) } }
    );

    expect(asked).toEqual(['FetchArticle', 'PatchArticle']);
    expect(sent['blockPatch'][0]).toEqual({ keep: 0 });
    expect(JSON.stringify(sent['blockPatch'][1])).toContain('Absatz 600 im');
    expect(entered.mock.calls.length).toBeLessThanOrEqual(30);
  }, 60_000);

  it('never takes longer than its time, and says what to do then', async () => {
    const blocks = [
      titleBlock,
      paragraphs(
        Array.from({ length: 17 }, (_, n) =>
          n % 2 ? '[a]('.repeat(4000) : `Absatz ${n}.`
        )
      ),
    ];
    const started = performance.now();

    await expect(
      save(
        {
          id: `article:${id}`,
          edits: [{ find: 'Absatz 0.', replace: 'Erster Absatz.' }],
        },
        { FetchArticle: { article: article({ blocks }) } }
      )
    ).rejects.toThrow(/too long to change here.*nothing was saved.*editor/);
    expect(performance.now() - started).toBeLessThan(1500);
  }, 60_000);

  it('reads edits full of unended lines [[block …]] in a moment', async () => {
    const started = performance.now();

    await expect(
      save({
        id: `article:${id}`,
        edits: Array.from({ length: 20 }, () => ({
          find: '[[block 1:'.repeat(2000),
          replace: '[[block 1:'.repeat(5000),
        })),
      })
    ).rejects.toThrow(/is not in the text/);
    expect(performance.now() - started).toBeLessThan(1000);
  }, 60_000);
});
