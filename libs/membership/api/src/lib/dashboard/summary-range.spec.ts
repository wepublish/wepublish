import { BadRequestException } from '@nestjs/common';
import { assertSummaryRange, monthsOf } from './summary-range';

describe('assertSummaryRange', () => {
  test('accepts 36 months, whether the end is the last moment or the next midnight', () => {
    const start = new Date('2024-01-01T00:00:00.000Z');

    expect(() =>
      assertSummaryRange(start, new Date('2026-12-31T23:59:59.999Z'))
    ).not.toThrow();
    expect(() =>
      assertSummaryRange(start, new Date('2027-01-01T00:00:00.000Z'))
    ).not.toThrow();
  });

  test('refuses more than 36 months and says what to do', () => {
    const tooLong = () =>
      assertSummaryRange(
        new Date('2024-01-01T00:00:00.000Z'),
        new Date('2027-01-01T00:00:00.001Z')
      );

    expect(tooLong).toThrow(BadRequestException);
    expect(tooLong).toThrow(/36 months.*several calls/);
  });

  test('leaves an end before the start to the caller', () => {
    expect(() =>
      assertSummaryRange(new Date('2024-01-01'), new Date('2023-01-01'))
    ).not.toThrow();
  });
});

describe('monthsOf', () => {
  test('lists the calendar months and cuts the last one to the range', () => {
    expect(
      monthsOf(
        new Date('2026-11-20T08:00:00.000Z'),
        new Date('2027-01-05T23:59:59.999Z')
      )
    ).toEqual([
      { month: '2026-11', end: new Date('2026-11-30T23:59:59.999Z') },
      { month: '2026-12', end: new Date('2026-12-31T23:59:59.999Z') },
      { month: '2027-01', end: new Date('2027-01-05T23:59:59.999Z') },
    ]);
  });

  test('is empty when the end is before the start', () => {
    expect(
      monthsOf(
        new Date('2026-11-20T00:00:00.000Z'),
        new Date('2026-11-19T23:59:59.999Z')
      )
    ).toEqual([]);
  });
});
