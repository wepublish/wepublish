import { fitAnswer, fitToolAnswer } from './fit-answer';

const entries = (count: number, size = 50) =>
  Array.from({ length: count }, (_, id) => ({ id, text: 'x'.repeat(size) }));

const fit = (answer: object, maxBytes: number) => {
  const text = fitAnswer(answer, maxBytes);

  expect(Buffer.byteLength(text)).toBeLessThanOrEqual(maxBytes);

  return JSON.parse(text);
};

describe('fitAnswer', () => {
  it('leaves an answer that fits as it is', () => {
    const answer = { data: { articles: { nodes: entries(3) } } };

    expect(fitAnswer(answer, 1000)).toBe(JSON.stringify(answer));
  });

  it('leaves out whole entries from the end and says how to go on', () => {
    const answer = {
      data: { articles: { nodes: entries(50), totalCount: 800 } },
    };
    const { truncated, data } = fit(answer, 2000);
    const shown = data.articles.nodes.length;

    expect(shown).toBeGreaterThan(15);
    expect(data.articles.nodes).toEqual(entries(shown));
    expect(data.articles.totalCount).toBe(800);
    expect(truncated).toBe(
      `Too long, so something is missing. articles.nodes: the first ${shown} of 50 entries (800 in all), go on with skip raised by ${shown}. Or ask for fewer fields.`
    );
  });

  it('puts the note first, so a client that cuts again does not lose it', () => {
    const text = fitAnswer({ data: { nodes: entries(50) } }, 1000);

    expect(text.startsWith('{"truncated":"')).toBe(true);
  });

  it('shortens the list that takes the most room first', () => {
    const { data, truncated } = fit(
      { data: { tags: entries(5), articles: { nodes: entries(100) } } },
      3000
    );

    expect(data.tags).toHaveLength(5);
    expect(data.articles.nodes.length).toBeLessThan(100);
    expect(truncated).not.toContain('tags');
  });

  it('goes into an entry that is too long by itself', () => {
    const { data, truncated } = fit(
      { data: { article: { title: 'Titel', blocks: entries(100, 200) } } },
      3000
    );

    expect(data.article.title).toBe('Titel');
    expect(data.article.blocks.length).toBeGreaterThan(5);
    expect(truncated).toContain('article.blocks: the first');
  });

  it('keeps one entry of a list and shortens what is in it', () => {
    const { data, truncated } = fit(
      { data: { articles: [{ blocks: entries(60, 200) }, { blocks: [] }] } },
      2000
    );

    expect(data.articles).toHaveLength(1);
    expect(data.articles[0].blocks.length).toBeGreaterThan(3);
    expect(truncated).toContain('articles: the first 1 of 2 entries');
    expect(truncated).toContain('articles.0.blocks: the first');
  });

  it('cuts a text that is too long by itself, without breaking a character', () => {
    const { data, truncated } = fit(
      { data: { newsletterCampaignPreview: '😀'.repeat(5000) } },
      1000
    );

    expect(data.newsletterCampaignPreview).toMatch(/^(😀)+…$/u);
    expect(truncated).toContain('newsletterCampaignPreview: the first');
    expect(truncated).toContain('of 10000 characters');
  });

  it('names each place once, with what it held at first', () => {
    const { truncated } = fit(
      {
        data: {
          a: entries(40, 40),
          b: entries(40, 41),
          c: entries(40, 42),
        },
      },
      1500
    );

    expect(truncated.match(/\ba: the first \d+ of 40 entries/g)).toHaveLength(
      1
    );
    expect(truncated.match(/\bb: the first \d+ of 40 entries/g)).toHaveLength(
      1
    );
    expect(truncated.match(/\bc: the first \d+ of 40 entries/g)).toHaveLength(
      1
    );
  });

  it('keeps the errors', () => {
    const errors = [{ message: 'Forbidden', path: ['users'] }];

    expect(
      fit({ errors, data: { nodes: entries(100), users: null } }, 1000).errors
    ).toEqual(errors);
  });

  it('does not change the answer it was given', () => {
    const answer = { data: { nodes: entries(100) } };

    fit(answer, 1000);

    expect(answer.data.nodes).toHaveLength(100);
  });

  it('stays quick and within the limit with a large, deep answer', () => {
    const deep = (level: number): unknown =>
      level ?
        {
          list: Array.from({ length: 6 }, () => deep(level - 1)),
          text: 'ä'.repeat(20),
        }
      : 'ö'.repeat(30);
    const started = Date.now();

    fit({ data: deep(6) }, 4000);

    expect(Date.now() - started).toBeLessThan(3000);
  });

  it('is done in a moment with the same long text under many names', () => {
    const blocks = Array.from({ length: 4 }, () => ({
      richText: { content: entries(8, 500) },
    }));
    const started = Date.now();
    const { data, truncated } = fit(
      {
        data: Object.fromEntries(
          Array.from({ length: 190 }, (_, index) => [`a${index}`, { blocks }])
        ),
      },
      80_000
    );

    expect(Date.now() - started).toBeLessThan(1000);
    expect(Object.keys(data)).toHaveLength(190);
    expect(truncated).toContain('more');
  }, 60_000);

  it('gives up on an answer made of too many small parts', () => {
    expect(
      fit(
        {
          data: Object.fromEntries(
            Array.from({ length: 5000 }, (_, index) => [`name${index}`, index])
          ),
        },
        2000
      )
    ).toEqual({ truncated: 'Too long. Ask for fewer fields.', data: null });
  });

  it('gives up at once on an answer more than 50 times too long, without cutting it', () => {
    const rows = Array.from({ length: 2000 }, (_, id) => ({
      id,
      amount: 100,
      paidAt: '2026-11-03T12:00:00.000Z',
    }));
    const answer = { data: { revenue: rows } };
    const parse = vi.spyOn(JSON, 'parse');

    try {
      const text = fitAnswer(answer, 2000);

      expect(parse).not.toHaveBeenCalled();
      expect(JSON.parse(text)).toEqual({
        truncated:
          'Too long: about 60 times what fits. Ask for fewer fields or a smaller take.',
        data: null,
      });
    } finally {
      parse.mockRestore();
    }
  });

  it('still cuts an answer up to 50 times too long', () => {
    const { truncated, data } = fit(
      { data: { articles: { nodes: entries(1300), totalCount: 5000 } } },
      2000
    );

    expect(data.articles.nodes.length).toBeGreaterThan(10);
    expect(truncated).toMatch(/articles\.nodes: the first \d+ of 1300 entries/);
  });

  it('keeps the shape of an answer without data', () => {
    const text = fitAnswer(
      {
        id: 'article:1',
        metadata: { status: 'draft' },
        text: 'ж'.repeat(5000),
      },
      2000
    );
    const answer = JSON.parse(text);

    expect(Buffer.byteLength(text)).toBeLessThanOrEqual(2000);
    expect(answer).toMatchObject({
      id: 'article:1',
      metadata: { status: 'draft' },
      text: expect.stringMatching(/^ж{500,}…$/),
      truncated: expect.stringMatching(
        /^Too long.*text: the first \d+ of 5000/
      ),
    });
    expect(answer).not.toHaveProperty('data');
  });

  it('says that a list other than nodes cannot be paged', () => {
    const { truncated } = fit(
      { data: { getImagesByTag: entries(400, 80) } },
      4000
    );

    expect(truncated).toMatch(
      /^Too long, so something is missing\. getImagesByTag: the first \d+ of 400 entries, cannot be paged: use a filter\. Or ask for fewer fields\.$/
    );
  });

  it('points to fetch for the blocks of an article or page', () => {
    const { truncated } = fit(
      { data: { article: { latest: { blocks: entries(100, 200) } } } },
      3000
    );

    expect(truncated).toMatch(
      /article\.latest\.blocks: the first \d+ of 100 entries, cannot be paged: read an article or page with fetch, in parts\./
    );
  });
});

describe('fitToolAnswer', () => {
  const fitTool = (answer: object, maxBytes: number) => {
    const text = fitToolAnswer(answer, maxBytes);

    expect(Buffer.byteLength(text)).toBeLessThanOrEqual(maxBytes);

    return JSON.parse(text);
  };

  it('shortens long texts before it leaves out entries', () => {
    const { comments, truncated } = fitTool(
      { comments: entries(20, 2500), total: 45, next: 'There are more.' },
      40_000
    );

    expect(comments).toHaveLength(20);
    expect(comments[0].text).toMatch(/^x{200,}…$/);
    expect(truncated).toBe(
      'Too long, so something is missing. Texts are shortened. Read an article or page in full with fetch.'
    );
  });

  it('leaves out entries if short texts are not enough, without a skip', () => {
    const { results, truncated } = fitTool(
      { results: entries(300, 500), total: { article: 300 } },
      40_000
    );

    expect(results.length).toBeLessThan(300);
    expect(truncated).toMatch(
      /^Too long, so something is missing\. Texts are shortened; results: the first \d+ of 300 entries\. Read an article or page in full with fetch\.$/
    );
  });

  it('never keeps the revision of a text it had to cut', () => {
    const answer = fitTool(
      {
        id: 'article:1',
        title: 'Budget',
        text: 'ж'.repeat(30_000),
        metadata: { status: 'draft', revision: 'r1' },
      },
      20_000
    );

    expect(answer.truncated).toMatch(/^Too long/);
    expect(answer.metadata).toEqual({ status: 'draft' });
  });

  it('ends with what the tool says about itself', () => {
    const { truncated } = JSON.parse(
      fitToolAnswer({ comments: entries(20, 2500) }, 20_000, 'Ask for fewer.')
    );

    expect(truncated).toBe(
      'Too long, so something is missing. Texts are shortened. Ask for fewer.'
    );
  });

  it('leaves an answer that fits as it is', () => {
    const answer = { id: 'article:1', metadata: { revision: 'r1' } };

    expect(fitToolAnswer(answer, 1000)).toBe(JSON.stringify(answer));
  });

  it('gives up on a tool answer far too long, so the tool answers that it asked for too much', () => {
    expect(
      JSON.parse(fitToolAnswer({ results: entries(3000, 100) }, 2000))
    ).toEqual({ truncated: expect.stringMatching(/^Too long/), data: null });
  });
});
