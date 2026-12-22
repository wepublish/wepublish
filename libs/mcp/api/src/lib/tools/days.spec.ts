import { clockTime, dayOf, localTime, momentOf, rangeOf } from './days';

const now = new Date('2026-12-17T23:30:00Z');
const timeZone = 'Europe/Zurich';

const days = (text: string, zone = timeZone) => {
  const { first, last } = dayOf(text, now, zone) ?? {};

  return first && [first, last].join(' ');
};

describe('dayOf', () => {
  it.each([
    ['2026', '2026-01-01 2026-12-31'],
    ['2026-02', '2026-02-01 2026-02-28'],
    ['2024-02', '2024-02-01 2024-02-29'],
    ['2026-11-03', '2026-11-03 2026-11-03'],
    ['2026-11-3', '2026-11-03 2026-11-03'],
    ['3.11.2026', '2026-11-03 2026-11-03'],
    ['03.11.26', '2026-11-03 2026-11-03'],
    ['11.2026', '2026-11-01 2026-11-30'],
    ['11/2026', '2026-11-01 2026-11-30'],
    ['03/11/2026', '2026-11-03 2026-11-03'],
    ['2026-11-03T23:30:00Z', '2026-11-04 2026-11-04'],
    ['2026-11-03T10:00:00+01:00', '2026-11-03 2026-11-03'],
    ['2026-11-03T10:00', '2026-11-03 2026-11-03'],
    ['2026-11-03 10:00:00', '2026-11-03 2026-11-03'],
    ['today', '2026-12-18 2026-12-18'],
    [' Heute ', '2026-12-18 2026-12-18'],
    ["aujourd'hui", '2026-12-18 2026-12-18'],
    ['gestern', '2026-12-17 2026-12-17'],
    ['tomorrow', '2026-12-19 2026-12-19'],
    ['November 2026', '2026-11-01 2026-11-30'],
    ['3. März 2026', '2026-03-03 2026-03-03'],
    ['3 mars 2026', '2026-03-03 2026-03-03'],
    ['1er août 2026', '2026-08-01 2026-08-01'],
    ['March 3, 2026', '2026-03-03 2026-03-03'],
  ])('reads %s', (text, expected) => {
    expect(days(text)).toBe(expected);
  });

  it.each([
    'soon',
    '',
    '2026-13',
    '2026-02-30',
    '31.04.2026',
    '20261103',
    '3.11.',
    'Foo 2026',
    '2026-11-03T99:00',
  ])('does not read "%s"', text => {
    expect(days(text)).toBeUndefined();
  });

  it('counts the day where the newsroom is', () => {
    expect(days('today', 'UTC')).toBe('2026-12-17 2026-12-17');
  });
});

describe('rangeOf', () => {
  it('covers both days completely', () => {
    expect(
      rangeOf({ from: '2026-03-28', to: '2026-03-29' }, now, timeZone)
    ).toEqual({
      from: new Date('2026-03-27T23:00:00Z'),
      before: new Date('2026-03-29T22:00:00Z'),
      firstDay: '2026-03-28',
      lastDay: '2026-03-29',
    });
  });

  it('may be open on either side', () => {
    expect(rangeOf({ from: '2026' }, now, timeZone)).toEqual({
      from: new Date('2025-12-31T23:00:00Z'),
      firstDay: '2026-01-01',
    });
    expect(rangeOf({ to: '2026-11' }, now, timeZone)).toEqual({
      before: new Date('2026-11-30T23:00:00Z'),
      lastDay: '2026-11-30',
    });
    expect(rangeOf({}, now, timeZone)).toEqual({});
    expect(rangeOf({ from: ' ', to: '' }, now, timeZone)).toEqual({});
  });

  it.each([{ from: 'soon' }, { to: 'soon' }])(
    'says how a date is written: %o',
    range => {
      expect(() => rangeOf(range, now, timeZone)).toThrow(/"soon".*2026-11-03/);
    }
  );

  it('refuses an end before the start', () => {
    expect(() =>
      rangeOf({ from: '2026-11', to: '2026-10-31' }, now, timeZone)
    ).toThrow(/2026-11-01.*2026-10-31/);
  });
});

describe('localTime', () => {
  it('names the time where the newsroom is', () => {
    expect(localTime('2026-07-01T10:05:30Z', timeZone)).toBe(
      '2026-07-01T12:05+02:00'
    );
    expect(localTime(new Date('2026-12-17T23:30:00Z'), timeZone)).toBe(
      '2026-12-18T00:30+01:00'
    );
    expect(localTime('2026-07-01T10:05:30Z', 'UTC')).toBe(
      '2026-07-01T10:05+00:00'
    );
  });

  it('has no time for what has none', () => {
    expect(localTime(null, timeZone)).toBeUndefined();
    expect(localTime(undefined, timeZone)).toBeUndefined();
  });
});

describe('momentOf', () => {
  it.each([
    ['2026-12-18 08:00', '2026-12-18 08:00'],
    ['2026-12-18T08:00', '2026-12-18 08:00'],
    ['2026-12-18T08:00:00', '2026-12-18 08:00'],
    ['2026-12-18T07:00:00Z', '2026-12-18 08:00'],
    ['2026-12-18T07:00:00.000Z', '2026-12-18 08:00'],
    ['2026-07-01T08:00:00+02:00', '2026-07-01 08:00'],
    ['2026-07-01 08:00', '2026-07-01 08:00'],
    ['18.12.2026 8:00', '2026-12-18 08:00'],
    ['18.12.2026, 08.30 Uhr', '2026-12-18 08:30'],
    ['3. März 2027 um 8 Uhr', '2027-03-03 08:00'],
    ['3 mars 2027 à 8h30', '2027-03-03 08:30'],
    ['March 3, 2027 at 8:15 pm', '2027-03-03 20:15'],
    ['March 3, 2027 at 12 am', '2027-03-03 00:00'],
    ['morgen 18:00', '2026-12-19 18:00'],
    ['tomorrow at 6pm', '2026-12-19 18:00'],
    ['heute 20:00', '2026-12-18 20:00'],
  ])('reads %s', (text, expected) => {
    const date = momentOf(text, now, timeZone);

    expect(date && clockTime(date, timeZone)).toBe(expected);
  });

  it('refuses a time the clock skips when it is put forward', () => {
    expect(() => momentOf('2027-03-28 02:30', now, timeZone)).toThrow(
      /no 02:30 on 2027-03-28.*clock.*Ask the person/
    );
    expect(
      clockTime(momentOf('2027-03-28 03:00', now, timeZone)!, timeZone)
    ).toBe('2027-03-28 03:00');
  });

  it.each(['now', ' Jetzt ', 'maintenant'])('reads %s', text => {
    expect(momentOf(text, now, timeZone)).toEqual(now);
  });

  it.each([
    '2026-12-18',
    'morgen',
    '18:00',
    '2026-12 08:00',
    '2026-12-18 25:00',
    '2026-12-18 08:75',
    '2026-02-30 08:00',
    'tomorrow at 13pm',
    'soon',
    '',
  ])('does not guess a time for "%s"', text => {
    expect(momentOf(text, now, timeZone)).toBeUndefined();
  });
});
