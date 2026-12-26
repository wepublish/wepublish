import { wordChanges } from './wordChanges';

const apply = (before: string, after: string) =>
  wordChanges(before, after).reduceRight(
    (text, change) =>
      text.slice(0, change.start) + change.text + text.slice(change.end),
    before
  );

describe('wordChanges', () => {
  it('names only the words that differ', () => {
    expect(
      wordChanges('Die Stadt geht zurük.', 'Die Stadt geht zurück.')
    ).toEqual([{ start: 15, end: 20, text: 'zurück' }]);
  });

  it('finds no change between equal texts', () => {
    expect(wordChanges('Bern', 'Bern')).toEqual([]);
  });

  it.each([
    ['', 'Neu.'],
    ['Alt.', ''],
    ['Eins zwei drei.', 'Drei zwei eins!'],
    ['Er sagt: «Nein.»', 'Er sagt klar: «Nein!»'],
    ['👩‍🚒 löscht', '👨‍🚒 löscht nicht'],
    ['a '.repeat(1500), 'b '.repeat(1500)],
  ])('turns the first text into the second: %#', (before, after) => {
    expect(apply(before, after)).toBe(after);
  });
});
