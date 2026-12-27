import { type ArticleTraits, selectArticles } from './article-selection';

const DAY = 24 * 60 * 60_000;
const NEWEST = new Date('2026-12-01T12:00:00Z').getTime();

const article = (
  index: number,
  overrides: Partial<ArticleTraits> = {}
): ArticleTraits => ({
  articleId: `article-${index}`,
  publishedAt: new Date(NEWEST - index * DAY),
  tags: ['politics'],
  authors: ['anna'],
  preTitle: null,
  size: 1000,
  ...overrides,
});

const archive = (
  length: number,
  traitsOf: (index: number) => Partial<ArticleTraits> = () => ({})
) => Array.from({ length }, (_, index) => article(index, traitsOf(index)));

const chosenFrom = (articles: ArticleTraits[], limit: number) => {
  const ids = selectArticles(articles, limit);

  return ids.map(
    id => articles.find(({ articleId }) => articleId === id) as ArticleTraits
  );
};

const counted = (values: string[]) =>
  values.reduce<Record<string, number>>(
    (counts, value) => ({ ...counts, [value]: (counts[value] ?? 0) + 1 }),
    {}
  );

describe('selectArticles', () => {
  it('takes every article once when there are no more than asked for', () => {
    const ids = selectArticles(archive(24), 200);

    expect(ids).toHaveLength(24);
    expect(new Set(ids).size).toBe(24);
    expect(selectArticles([], 200)).toEqual([]);
  });

  it('chooses the same articles every time', () => {
    const articles = archive(500, index => ({ tags: [`tag-${index % 7}`] }));

    expect(selectArticles(articles, 200)).toEqual(
      selectArticles(articles, 200)
    );
    expect(new Set(selectArticles(articles, 200)).size).toBe(200);
  });

  it('gives small topics and authors a voice without losing sight of the big ones', () => {
    const articles = archive(900, index => ({
      tags: [index % 90 === 5 ? 'chess' : 'politics'],
      authors: [index % 45 === 7 ? 'guest' : 'anna'],
    }));
    const chosen = chosenFrom(articles, 100);
    const tags = counted(chosen.flatMap(({ tags }) => tags));
    const authors = counted(chosen.flatMap(({ authors }) => authors));

    // Their plain share would be 1 and 2 of 100.
    expect(tags['chess']).toBeGreaterThanOrEqual(5);
    expect(authors['guest']).toBeGreaterThanOrEqual(5);
    expect(tags['politics']).toBeGreaterThan(tags['chess']);
    expect(authors['anna']).toBeGreaterThan(authors['guest']);
  });

  it('does not take tags for topics that were hardly ever used', () => {
    const chosen = chosenFrom(
      archive(600, index => ({
        tags: [index % 2 ? 'politics' : `once-${index}`],
      })),
      100
    );
    const politics = chosen.filter(({ tags }) => tags.includes('politics'));

    expect(politics.length).toBeGreaterThanOrEqual(40);
    expect(politics.length).toBeLessThanOrEqual(60);
  });

  it('includes the sections and genres the kicker names', () => {
    const chosen = chosenFrom(
      archive(600, index => ({
        preTitle: index % 60 === 11 ? 'Kommentar ' : `Kicker ${index}`,
      })),
      100
    );

    expect(
      chosen.filter(({ preTitle }) => preTitle === 'Kommentar ').length
    ).toBeGreaterThanOrEqual(5);
  });

  it('covers the whole period although most articles are recent', () => {
    const chosen = chosenFrom(
      archive(800, index => ({
        publishedAt: new Date(NEWEST - (index < 600 ? 5 : index - 200) * DAY),
      })),
      100
    );
    const old = chosen.filter(
      ({ publishedAt }) =>
        publishedAt && publishedAt.getTime() < NEWEST - 100 * DAY
    );

    expect(old.length).toBeGreaterThan(30);
  });

  it('takes short and long articles alike', () => {
    const chosen = chosenFrom(
      archive(600, index => ({ size: index < 200 ? 9000 : 100 + index })),
      90
    );
    const long = chosen.filter(({ size }) => size === 9000);

    expect(long.length).toBeGreaterThanOrEqual(25);
    expect(long.length).toBeLessThanOrEqual(35);
  });

  it('copes with articles without tags, authors or a date', () => {
    const chosen = chosenFrom(
      archive(300, index =>
        index % 2 ? { tags: [], authors: [], publishedAt: null } : {}
      ),
      50
    );

    expect(chosen).toHaveLength(50);
    expect(chosen.some(({ tags }) => !tags.length)).toBe(true);
  });

  it('is varied from the first articles on, so that a stopped pass is too', () => {
    const [first, second, third] = chosenFrom(
      archive(300, index => ({ tags: [`tag-${Math.floor(index / 100)}`] })),
      200
    );

    expect(
      new Set([first, second, third].map(({ tags }) => tags[0])).size
    ).toBe(3);
  });
});
