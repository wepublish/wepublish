import { fitAnswer } from './fit-answer';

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
      40_000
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
});
