import {
  NoTimeLeft,
  TimeLimit,
  timeLimit,
  TookTooLong,
} from '../content/time-limit';
import { OperationRefused } from '../graphql/operation-guard';

export type Edit = { find: string; replace: string };

const QUOTES = '"„“”«»‹›';
const APOSTROPHES = "'’‘‚`";
const DASHES = '-–—‑';
const SEARCH_TIME = 500;
const MAX_TOLERANT = 2000;

const tolerant = (words: string) =>
  new RegExp(
    words
      .trim()
      .split(/\s+/)
      .map(word =>
        [...word.replace(/\\(?=[!-/:-@[-`{-~])/g, '')]
          .map(letter => {
            const same = [QUOTES, APOSTROPHES, DASHES].find(letters =>
              letters.includes(letter)
            );

            return (
              same ? `\\\\?[${same.replace(/-/, '\\-')}]`
              : /[$()*+./?[\\\]^{|}]/.test(letter) ? `\\\\?\\${letter}`
              : /[!-/:-@[-`{-~]/.test(letter) ? `\\\\?${letter}`
              : letter
            );
          })
          .join('')
      )
      .join('\\s+'),
    'gu'
  );

const quoted = (words: string) =>
  `"${words.length > 80 ? `${words.slice(0, 80)}…` : words}"`;

const placesOf = (text: string, find: string) => {
  const exact = text.split(find).length - 1;

  if (exact) {
    const start = text.indexOf(find);

    return { count: exact, start, end: start + find.length };
  }

  const matches =
    find.length > MAX_TOLERANT ? [] : [...text.matchAll(tolerant(find))];
  const start = matches[0]?.index ?? 0;

  return {
    count: matches.length,
    start,
    end: start + (matches[0]?.[0].length ?? 0),
  };
};

const replaceEach = (text: string, edits: Edit[]) =>
  edits.reduce((current, { find, replace }) => {
    if (!find.trim()) {
      throw new OperationRefused(
        '`find` is empty. Send the words to replace, or the words before the place where something is added.'
      );
    }

    const { count, start, end } = placesOf(current, find);

    if (!count) {
      throw new OperationRefused(
        `${quoted(find)} is not in the text. Copy the words from fetch with version: draft; nothing was saved.`
      );
    }

    if (count > 1) {
      throw new OperationRefused(
        `${quoted(find)} is there ${count} times. Send more of the words around it; nothing was saved.`
      );
    }

    return `${current.slice(0, start)}${replace}${current.slice(end)}`;
  }, text);

export const applyEdits = (
  text: string,
  edits: Edit[],
  within: TimeLimit = timeLimit(SEARCH_TIME)
) => {
  try {
    return within(() => replaceEach(text, edits), SEARCH_TIME);
  } catch (error) {
    if (error instanceof NoTimeLeft) {
      throw new OperationRefused(
        'This article is too long to change here; nothing was saved. Give the person its edit_url from fetch to change it in the editor.'
      );
    }

    if (error instanceof TookTooLong) {
      throw new OperationRefused(
        'Looking for `find` takes too long. Send fewer words in each `find`, exactly as they are in the text; nothing was saved.'
      );
    }

    throw error;
  }
};
