import { isSameValue } from '@wepublish/form/core';
import { decodeDraft, encodeDraft } from './draft-codec';

describe('draft codec', () => {
  it.each([
    ['a date', new Date('2026-01-02T03:04:05.000Z')],
    ['null', null],
    ['undefined', undefined],
    ['a string', 'text'],
    ['a number', 4.5],
    ['an array with dates', [{ at: new Date(0), tags: ['a'] }]],
    ['an object holding a $date key', { $date: 'not a date', other: 1 }],
  ])('round-trips %s', (_, value) => {
    const decoded = decodeDraft(encodeDraft(value));

    expect(isSameValue(decoded, value)).toBe(true);
  });

  it('keeps a date a Date', () => {
    expect(decodeDraft(encodeDraft(new Date(5)))).toEqual(new Date(5));
  });

  it('round-trips an invalid date as an invalid date', () => {
    const decoded = decodeDraft(encodeDraft(new Date(NaN)));

    expect(decoded).toBeInstanceOf(Date);
    expect(Number.isNaN((decoded as Date).getTime())).toBe(true);
  });
});
