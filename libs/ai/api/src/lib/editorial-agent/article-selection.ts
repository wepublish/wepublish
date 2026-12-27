export type ArticleTraits = {
  articleId: string;
  publishedAt: Date | null;
  tags: string[];
  authors: string[];
  /** Mostly names the section or the genre, for example "Kommentar". */
  preTitle: string | null;
  /** Anything that grows with the length of the text. */
  size: number;
};

type Dimension = {
  /** The values of every article, as positions in `shares`. */
  valuesOf: number[][];
  /** Which part of the selection each value should get; together 1. */
  shares: number[];
};

// A tag or a kicker that was hardly ever used is not a topic of its own.
const SEEN_OFTEN_ENOUGH = 3;
const RARE = 'rare';
const NONE = 'none';

const quarterOf = (date: Date | null) =>
  date ?
    `${date.getUTCFullYear()}-${Math.floor(date.getUTCMonth() / 3)}`
  : NONE;

function lengthsOf(articles: readonly ArticleTraits[]): string[] {
  const sizes = articles.map(({ size }) => size).sort((a, b) => a - b);
  const medium = sizes[Math.floor(sizes.length / 3)];
  const long = sizes[Math.floor((sizes.length * 2) / 3)];

  return articles.map(({ size }) =>
    size >= long ? 'long'
    : size >= medium ? 'medium'
    : 'short'
  );
}

function dimensionOf(labels: readonly (readonly string[])[]): Dimension {
  const seen = new Map<string, number>();

  for (const label of labels.flatMap(own => [...new Set(own)])) {
    seen.set(label, (seen.get(label) ?? 0) + 1);
  }

  const positions = new Map<string, number>();
  const weights: number[] = [];
  const valuesOf = labels.map(own => {
    const values = new Set(
      own.length ?
        own.map(label =>
          (seen.get(label) ?? 0) < SEEN_OFTEN_ENOUGH ? RARE : `is:${label}`
        )
      : [NONE]
    );

    return [...values].map(value => {
      const position = positions.get(value) ?? positions.size;

      positions.set(value, position);
      weights[position] = (weights[position] ?? 0) + 1 / values.size;

      return position;
    });
  });
  // The square root lets small topics have a say without drowning the big ones.
  const softened = weights.map(Math.sqrt);
  const total = softened.reduce((sum, weight) => sum + weight, 0);

  return { valuesOf, shares: softened.map(weight => weight / total) };
}

/**
 * Picks articles that together stand for the whole: topics, authors, sections,
 * length and time of publication. The same articles give the same selection.
 *
 * One article after the other is taken, always the one with most of what is
 * still missing. The order is kept, so its beginning is just as varied.
 */
export function selectArticles(
  articles: readonly ArticleTraits[],
  limit: number
): string[] {
  const lengths = lengthsOf(articles);
  const dimensions = [
    articles.map(({ tags }) => tags),
    articles.map(({ authors }) => authors),
    articles.map(({ preTitle }) => (preTitle?.trim() ? [preTitle.trim()] : [])),
    articles.map(({ publishedAt }) => [quarterOf(publishedAt)]),
    lengths.map(length => [length]),
  ].map(dimensionOf);
  const chosenOf = dimensions.map(({ shares }) => shares.map(() => 0));
  const left = new Set(articles.keys());
  const selection: string[] = [];

  while (left.size && selection.length < limit) {
    const missing = dimensions.map(({ shares }, dimension) =>
      shares.map(
        (share, value) =>
          share * (selection.length + 1) - chosenOf[dimension][value]
      )
    );
    let best = -1;
    let bestScore = -Infinity;

    for (const index of left) {
      let score = 0;

      for (let dimension = 0; dimension < dimensions.length; dimension++) {
        const values = dimensions[dimension].valuesOf[index];
        let sum = 0;

        for (const value of values) {
          sum += missing[dimension][value];
        }

        score += sum / values.length;
      }

      if (score > bestScore) {
        best = index;
        bestScore = score;
      }
    }

    left.delete(best);
    selection.push(articles[best].articleId);
    dimensions.forEach(({ valuesOf }, dimension) => {
      const values = valuesOf[best];

      for (const value of values) {
        chosenOf[dimension][value] += 1 / values.length;
      }
    });
  }

  return selection;
}
