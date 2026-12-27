import { fitToolAnswer } from '../graphql/fit-answer';
import { comments, moderateComments } from './comments';
import { fakeContext } from './testing';

const articleId = 'clx4k2p1c0000qzrmn831i7rn';
const first = 'clx4k2p1c0000qzrmn831i7c1';
const second = 'clx4k2p1c0000qzrmn831i7c2';
const ALL = ['CAN_GET_COMMENTS', 'CAN_TAKE_COMMENT_ACTION'];

const text = (words: string) => ({
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text', text: words }] }],
});

const comment = (id: string, overrides = {}) => ({
  id,
  itemID: articleId,
  itemType: 'article',
  parentID: null,
  title: null,
  text: text('Guter Artikel!'),
  state: 'pendingApproval',
  rejectionReason: null,
  authorType: 'guestUser',
  createdAt: '2026-12-16T07:30:00Z',
  ...overrides,
});

const answers = (nodes: unknown[], totalCount = nodes.length) => ({
  ListComments: { comments: { totalCount, nodes } },
  CommentedArticles: {
    articles: { nodes: [{ id: articleId, published: { title: 'Budget' } }] },
  },
});

describe('comments', () => {
  it('lists those that wait, the oldest first', async () => {
    const context = fakeContext(
      answers([comment(first, { title: 'Danke' })], 21),
      { permissions: ALL, mayWrite: true }
    );
    const result = await comments.run({}, context);

    expect(context.asked).toEqual([
      {
        name: 'ListComments',
        variables: {
          filter: { states: ['pendingApproval'] },
          order: 'Ascending',
          take: 20,
          skip: 0,
        },
      },
      { name: 'CommentedArticles', variables: { ids: [articleId] } },
    ]);
    expect(result).toEqual({
      comments: [
        {
          id: `comment:${first}`,
          status: 'waiting',
          on: 'Budget',
          item: `article:${articleId}`,
          written_at: '2026-12-16T08:30+01:00',
          written_by: 'guest',
          title: 'Danke',
          text: 'Guter Artikel!',
          url: `https://editor.example.ch/comments/edit/${first}`,
        },
      ],
      total: 21,
      note: expect.stringMatching(/readers wrote.*moderate_comments/i),
      next: expect.stringMatching(
        /^There are more: call comments with \{"status":"waiting","page":2\}\. /
      ),
    });
  });

  it('names the whole next call with the article as it was given', async () => {
    const context = fakeContext(
      {
        ...answers([comment(first)], 45),
        CommentedItem: { article: { id: articleId } },
      },
      { permissions: ALL }
    );
    const { next } = await comments.run(
      { article: 'https://example.ch/a/budget', page: 2 },
      context
    );

    expect(next).toBe(
      'There are more: call comments with {"article":"https://example.ch/a/budget","status":"all","page":3}.'
    );
  });

  it('says how to see fewer at once when the answer is too long', async () => {
    const long = Array.from({ length: 20 }, (_, index) =>
      comment(`clx4k2p1c0000qzrmn831i7${String(index).padStart(2, '0')}`, {
        text: text('Ein langer Kommentar. '.repeat(70)),
      })
    );
    const output = await comments.run(
      {},
      fakeContext(answers(long, 45), { permissions: ALL })
    );
    const { truncated } = JSON.parse(
      fitToolAnswer(output, 12_000, comments.whenCut)
    );

    expect(truncated).toMatch(
      /Texts are shortened\. .*url.*call comments with article: /
    );
    expect(truncated).not.toMatch(/fetch/);
  });

  it('says where the last page is if asked for one behind it', async () => {
    const context = fakeContext(answers([], 25), { permissions: ALL });
    const result = await comments.run({ status: 'approved', page: 4 }, context);

    expect(result.note).toBe(
      'Page 4 is past the end: all 25 are on pages 1 to 2.'
    );
    expect(result).not.toHaveProperty('next');
  });

  it.each([
    ['approved', ['approved'], 'Descending'],
    ['rejected', ['rejected'], 'Descending'],
    ['sent_back', ['pendingUserChanges'], 'Descending'],
    ['all', undefined, 'Descending'],
  ] as const)('lists those that are %s', async (status, states, order) => {
    const context = fakeContext(answers([]), { permissions: ALL });
    const result = await comments.run({ status }, context);

    expect(context.asked[0].variables).toMatchObject({
      filter: states ? { states } : {},
      order,
    });
    expect(context.asked).toHaveLength(1);
    expect(result).toEqual({
      comments: [],
      total: 0,
      note: expect.stringMatching(/no comments/i),
    });
  });

  it('lists those of one article, also by its link', async () => {
    const context = fakeContext(
      {
        ...answers([comment(first)]),
        CommentedItem: { article: { id: articleId } },
      },
      { permissions: ALL }
    );
    await comments.run(
      { article: 'https://example.ch/a/budget', status: 'all', page: 2 },
      context
    );

    expect(context.asked[0]).toEqual({
      name: 'CommentedItem',
      variables: { slug: 'budget', isArticle: true },
    });
    expect(context.asked[1].variables).toMatchObject({
      filter: { itemID: articleId },
      skip: 20,
    });

    await comments.run({ article: `article:${articleId}` }, context);

    expect(context.asked.at(-2)?.variables).toMatchObject({
      filter: { itemID: articleId },
      order: 'Descending',
    });
  });

  it('finds the comments of the home page', async () => {
    const context = fakeContext(
      {
        ...answers([]),
        CommentedItem: { page: { id: 'clx4k2p1c0000qzrmn831ipag' } },
      },
      { permissions: ALL }
    );
    await comments.run({ article: 'https://example.ch/' }, context);

    expect(context.asked[0]).toEqual({
      name: 'CommentedItem',
      variables: { slug: '', isArticle: false },
    });
    expect(context.asked[1].variables).toMatchObject({
      filter: { itemID: 'clx4k2p1c0000qzrmn831ipag' },
    });
  });

  it('takes an address that looks like an id', async () => {
    const context = fakeContext(
      {
        ...answers([]),
        CommentedItem: ({ slug }: any) => ({
          article: slug === 'jahresrueckblick2026' ? { id: articleId } : null,
        }),
      },
      { permissions: ALL }
    );
    await comments.run({ article: 'article:jahresrueckblick2026' }, context);

    expect(context.asked.slice(0, 2)).toEqual([
      {
        name: 'CommentedItem',
        variables: { id: 'jahresrueckblick2026', isArticle: true },
      },
      {
        name: 'CommentedItem',
        variables: { slug: 'jahresrueckblick2026', isArticle: true },
      },
    ]);
    expect(context.asked[2].variables).toMatchObject({
      filter: { itemID: articleId },
    });
  });

  it('says to start again at the first page once some were moderated', async () => {
    const context = fakeContext(answers([comment(first)], 45), {
      permissions: ALL,
      mayWrite: true,
    });
    const { next } = await comments.run({}, context);

    expect(next).toMatch(/"page":2/);
    expect(next).toMatch(/approved or rejected.*page: 1/);
  });

  it('keeps long ones short and says what they answer and why they were rejected', async () => {
    const context = fakeContext(
      answers([
        comment(first, {
          text: text('wort '.repeat(1000)),
          parentID: second,
          state: 'rejected',
          rejectionReason: 'spam',
          authorType: 'verifiedUser',
          itemType: 'page',
        }),
      ]),
      { permissions: ALL }
    );
    const { comments: list } = await comments.run({ status: 'all' }, context);

    expect(list[0].text.length).toBeLessThanOrEqual(1501);
    expect(list[0]).toMatchObject({
      status: 'rejected',
      rejected_for: 'spam',
      answers: `comment:${second}`,
      written_by: 'reader with an account',
      item: `page:${articleId}`,
    });
    expect(list[0]).not.toHaveProperty('on');
  });

  it('shows what readers wrote as they wrote it', async () => {
    const context = fakeContext(
      answers([
        comment(first, {
          text: {
            type: 'doc',
            content: [
              {
                type: 'paragraph',
                content: [
                  { type: 'text', text: 'Kauft *billig* auf www.example.org' },
                ],
              },
              {
                type: 'paragraph',
                content: [{ type: 'text', text: '1. Preis: 5 € [sic]' }],
              },
            ],
          },
        }),
      ]),
      { permissions: ALL }
    );
    const { comments: list } = await comments.run({}, context);

    expect(list[0].text).toBe(
      'Kauft *billig* auf www.example.org\n1. Preis: 5 € [sic]'
    );
  });

  it('does not mention what the connection cannot do', async () => {
    const result = await comments.run(
      {},
      fakeContext(answers([comment(first)]), { permissions: ALL })
    );

    expect(result.note).not.toMatch(/moderate_comments/);
  });

  it.each([
    [{}, [], /may not see comments/],
    [{ article: 'event:x' }, ALL, /article or a page/],
    [{ article: 'https://example.ch/a/nix' }, ALL, /no article or page/],
  ])('refuses %o', async (input, permissions, message) => {
    await expect(
      comments.run(
        input,
        fakeContext(
          { ...answers([]), CommentedItem: { article: null } },
          { permissions }
        )
      )
    ).rejects.toThrow(message);
  });
});

describe('moderate_comments', () => {
  const contextOf = (states: Record<string, string>, permissions = ALL) =>
    fakeContext(
      {
        CommentState: ({ id }: any) =>
          states[id] ?
            { comment: { id, state: states[id], text: text(`Text ${id}`) } }
          : {},
        ApproveComment: { approveComment: { id: 'x' } },
        RejectComment: { rejectComment: { id: 'x' } },
      },
      { permissions, mayWrite: true }
    );

  it('approves and rejects', async () => {
    const context = contextOf({
      [first]: 'pendingApproval',
      [second]: 'pendingApproval',
    });
    const result = await moderateComments.run(
      { approve: [`comment:${first}`], reject: [second], reason: 'spam' },
      context
    );

    expect(context.asked.filter(({ name }) => /^(App|Rej)/.test(name))).toEqual(
      [
        { name: 'ApproveComment', variables: { id: first } },
        {
          name: 'RejectComment',
          variables: { id: second, rejectionReason: 'spam' },
        },
      ]
    );
    expect(result).toEqual({
      approved: [{ id: `comment:${first}`, text: `Text ${first}` }],
      rejected: [{ id: `comment:${second}`, text: `Text ${second}` }],
      note: expect.stringMatching(/online/),
    });
  });

  it('changes nothing if one of them is not there', async () => {
    const context = contextOf({ [first]: 'pendingApproval' });

    await expect(
      moderateComments.run({ approve: [first, second] }, context)
    ).rejects.toThrow(
      new RegExp(`no comment "${second}".*nothing was changed`)
    );
    expect(context.asked.map(({ name }) => name)).toEqual([
      'CommentState',
      'CommentState',
    ]);
  });

  it('leaves alone what is like that already', async () => {
    const context = contextOf({ [first]: 'approved' });
    const result = await moderateComments.run({ approve: [first] }, context);

    expect(context.asked.map(({ name }) => name)).toEqual(['CommentState']);
    expect(result).toEqual({
      approved: [],
      rejected: [],
      note: expect.stringMatching(/already/),
    });
  });

  it('rejects again for another reason', async () => {
    const context = fakeContext(
      {
        CommentState: ({ id }: any) => ({
          comment: {
            id,
            state: 'rejected',
            rejectionReason: 'spam',
            text: text('Kauf jetzt'),
          },
        }),
        RejectComment: { rejectComment: { id: 'x' } },
      },
      { permissions: ALL, mayWrite: true }
    );

    const same = await moderateComments.run(
      { reject: [first], reason: 'spam' },
      context
    );
    const other = await moderateComments.run(
      { reject: [first], reason: 'misconduct' },
      context
    );

    expect(same.rejected).toEqual([]);
    expect(other.rejected).toEqual([
      { id: `comment:${first}`, text: 'Kauf jetzt' },
    ]);
    expect(
      context.asked.filter(({ name }) => name === 'RejectComment')
    ).toEqual([
      {
        name: 'RejectComment',
        variables: { id: first, rejectionReason: 'misconduct' },
      },
    ]);
  });

  it('says where the next waiting ones are', async () => {
    const context = contextOf({ [first]: 'pendingApproval' });
    const { note } = await moderateComments.run({ approve: [first] }, context);

    expect(note).toMatch(/page: 1/);
  });

  it.each([
    [{}, ALL, /`approve` or `reject`/],
    [{ approve: [], reject: [] }, ALL, /`approve` or `reject`/],
    [{ reject: [first] }, ALL, /`reason`.*spam.*misconduct/],
    [
      { approve: [first], reject: [`comment:${first}`], reason: 'spam' },
      ALL,
      /both/,
    ],
    [{ approve: ['article:x'] }, ALL, /comment:…/],
    [{ approve: [first] }, ['CAN_GET_COMMENTS'], /may not approve or reject/],
  ] as const)('refuses %o', async (input, permissions, message) => {
    const context = contextOf({ [first]: 'pendingApproval' }, [...permissions]);

    await expect(moderateComments.run(input as never, context)).rejects.toThrow(
      message
    );
    expect(context.asked).toEqual([]);
  });
});
