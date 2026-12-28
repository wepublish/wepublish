import { toReviewBlocks } from './article-text';
import { isRecord } from './findings';

export type ReviewedVersion = {
  preTitle?: string | null;
  title?: string | null;
  lead?: string | null;
  blocks: unknown;
};

type PlacedBlock = { index: number; type: string; text: string };

const MIN_SIMILARITY = 0.4;
const WORD = /[\p{L}\p{N}]+/gu;

const wordsOf = (text: string): string[] =>
  text.toLowerCase().match(WORD) ?? [];

const countWords = (words: readonly string[]) => {
  const counts = new Map<string, number>();

  for (const word of words) {
    counts.set(word, (counts.get(word) ?? 0) + 1);
  }

  return counts;
};

const sharedWords = (left: readonly string[], right: readonly string[]) => {
  const available = countWords(right);
  let shared = 0;

  for (const word of left) {
    const count = available.get(word) ?? 0;

    if (count) {
      available.set(word, count - 1);
      shared++;
    }
  }

  return shared;
};

const similarity = (left: string, right: string) => {
  const [leftWords, rightWords] = [wordsOf(left), wordsOf(right)];
  const total = leftWords.length + rightWords.length;

  return total ? (2 * sharedWords(leftWords, rightWords)) / total : 0;
};

const placedBlocks = (blocks: unknown): PlacedBlock[] => {
  if (!Array.isArray(blocks)) {
    return [];
  }

  const texts = new Map(
    toReviewBlocks(blocks).map(({ index, text }) => [index, text])
  );

  return blocks.flatMap((block, index) =>
    isRecord(block) && typeof block['type'] === 'string' ?
      [{ index, type: block['type'], text: texts.get(index) ?? '' }]
    : []
  );
};

// Blocks have no ids of their own, so they are recognised by what they say.
// For every block of the first version: its position in the second.
export function placeBlocks(
  before: unknown,
  after: unknown
): (number | null)[] {
  const positions: (number | null)[] =
    Array.isArray(before) ? before.map(() => null) : [];
  let missing = placedBlocks(before);
  let free = placedBlocks(after);

  const place = (block: PlacedBlock, position: PlacedBlock) => {
    positions[block.index] = position.index;
    missing = missing.filter(other => other !== block);
    free = free.filter(other => other !== position);
  };

  for (const block of missing) {
    const same = free.find(
      ({ type, text }) =>
        block.text && type === block.type && text === block.text
    );

    if (same) {
      place(block, same);
    }
  }

  const candidates = missing
    .flatMap(block =>
      free
        .filter(({ type }) => type === block.type)
        .map(position => ({
          block,
          position,
          score: similarity(block.text, position.text),
        }))
    )
    .filter(({ score }) => score >= MIN_SIMILARITY)
    .sort((left, right) => right.score - left.score);

  for (const { block, position } of candidates) {
    if (missing.includes(block) && free.includes(position)) {
      place(block, position);
    }
  }

  // Blocks without text go together in order when the numbers add up, and so
  // does the only block of its type, such as a title written anew.
  for (const type of new Set(missing.map(block => block.type))) {
    const blocks = missing.filter(block => block.type === type);
    const places = free.filter(block => block.type === type);
    const only = [before, after].every(
      version =>
        placedBlocks(version).filter(block => block.type === type).length === 1
    );
    const wordless = [...blocks, ...places].every(({ text }) => !text);

    if (blocks.length === places.length && (only || wordless)) {
      blocks.forEach((block, index) => place(block, places[index]));
    }
  }

  return positions;
}

const textOf = ({ preTitle, title, lead, blocks }: ReviewedVersion): string =>
  [preTitle, title, lead, ...toReviewBlocks(blocks).map(({ text }) => text)]
    .filter(Boolean)
    .join('\n');

const comparable = (text: string) => ` ${wordsOf(text).join(' ')} `;

// A quote the model did not copy word for word is in neither version; nothing
// can be said about it.
export function changedQuotes<T extends { quote: string | null }>(
  findings: readonly T[],
  before: ReviewedVersion,
  after: ReviewedVersion
): T[] {
  const reviewed = comparable(textOf(before));
  const current = comparable(textOf(after));

  return findings.filter(({ quote }) => {
    const words = quote ? comparable(quote) : '';

    return (
      !!words.trim() && reviewed.includes(words) && !current.includes(words)
    );
  });
}

// How much of the current text the review has not seen, in percent.
export function newTextShare(
  before: ReviewedVersion,
  after: ReviewedVersion
): number {
  const current = wordsOf(textOf(after));

  return current.length ?
      Math.round(
        (1 - sharedWords(current, wordsOf(textOf(before))) / current.length) *
          100
      )
    : 0;
}
