import { setTestLocale } from '@wepublish/mocks/website';
import i18next from 'i18next';

import { isMidnight } from './date-format';
import { runInTimeZone, swissTime } from './testing/swiss-time';
import { wepublishSiteTenant } from './wepublish-site-tenant';

// Servers often run in UTC, the site still shows the times of Switzerland
runInTimeZone('UTC');

// Through the builder, as the components call them
const format = (date: Date, includeTime?: boolean) =>
  wepublishSiteTenant.builder.date?.format?.(date, includeTime);
const formatRange = (start: Date, end?: Date | null) =>
  wepublishSiteTenant.builder.date?.formatRange?.(start, end);

// Swiss times, as the editor saves them
const pad = (value: number) => String(value).padStart(2, '0');
const at = (month: number, day: number, hours = 0, minutes = 0, year = 2026) =>
  swissTime(`${year}-${pad(month)}-${pad(day)}T${pad(hours)}:${pad(minutes)}`);

describe('date format', () => {
  describe('of a date', () => {
    const date = at(4, 9, 15, 30);

    it('writes the date and the time in German', () => {
      expect(format(date)).toBe('09. April 2026 um 15:30');
    });

    it('writes the date of an article in German', () => {
      expect(format(date, false)).toBe('09. April 2026');
    });

    it('writes the date and the time in French', () => {
      setTestLocale('fr');

      expect(format(date)).toBe('9 avril 2026 à 15h30');
    });

    it('writes the date of an article in French', () => {
      setTestLocale('fr');

      expect(format(date, false)).toBe('9 avril 2026');
    });

    it('falls back to German for another language', async () => {
      await i18next.changeLanguage('it');

      expect(format(date, false)).toBe('09. April 2026');
    });
  });

  describe('of an event', () => {
    it('shows the weekday, the date and the hours of an event on one day', () => {
      expect(formatRange(at(10, 16, 14), at(10, 16, 16))).toBe(
        'Freitag, 16. Oktober 2026, 14–16 Uhr'
      );
    });

    it('shows the minutes when an event does not start on the hour', () => {
      expect(formatRange(at(11, 18, 13, 30), at(11, 18, 15))).toBe(
        'Mittwoch, 18. November 2026, 13.30–15 Uhr'
      );
    });

    it('shows only the start time when the event has no end', () => {
      expect(formatRange(at(11, 18, 13, 30), null)).toBe(
        'Mittwoch, 18. November 2026, 13.30 Uhr'
      );
    });

    it('leaves out the time of an event that lasts the whole day', () => {
      expect(formatRange(at(11, 18))).toBe('Mittwoch, 18. November 2026');
    });

    it('joins the days of an event over several days in the same month', () => {
      expect(formatRange(at(10, 17), at(10, 19))).toBe('17.–19. Oktober 2026');
    });

    it('names both months of an event over the end of a month', () => {
      expect(formatRange(at(9, 30), at(10, 2))).toBe(
        '30. September – 2. Oktober 2026'
      );
    });

    it('names both years of an event over the new year', () => {
      expect(formatRange(at(12, 30), at(1, 2, 0, 0, 2027))).toBe(
        '30. Dezember 2026 – 2. Januar 2027'
      );
    });

    describe('in French', () => {
      beforeEach(() => setTestLocale('fr'));

      it('shows the weekday, the date and the hours of an event on one day', () => {
        expect(formatRange(at(10, 16, 14), at(10, 16, 16))).toBe(
          'vendredi 16 octobre 2026, 14h–16h'
        );
      });

      it('shows the minutes when an event does not start on the hour', () => {
        expect(formatRange(at(11, 18, 13, 30), at(11, 18, 15))).toBe(
          'mercredi 18 novembre 2026, 13h30–15h'
        );
      });

      it('shows only the start time when the event has no end', () => {
        expect(formatRange(at(11, 18, 13, 30), null)).toBe(
          'mercredi 18 novembre 2026, 13h30'
        );
      });

      it('leaves out the time of an event that lasts the whole day', () => {
        expect(formatRange(at(11, 18))).toBe('mercredi 18 novembre 2026');
      });

      it('joins the days of an event over several days in the same month', () => {
        expect(formatRange(at(10, 17), at(10, 19))).toBe('17–19 octobre 2026');
      });

      it('names both months of an event over the end of a month', () => {
        expect(formatRange(at(9, 30), at(10, 2))).toBe(
          '30 septembre – 2 octobre 2026'
        );
      });

      it('names both years of an event over the new year', () => {
        expect(formatRange(at(12, 30), at(1, 2, 0, 0, 2027))).toBe(
          '30 décembre 2026 – 2 janvier 2027'
        );
      });
    });
  });

  describe('in English', () => {
    beforeEach(() => setTestLocale('en'));

    it('writes the date and the time', () => {
      expect(format(at(4, 9, 15, 30))).toBe('9 April 2026 at 15:30');
    });

    it('writes the date of an article', () => {
      expect(format(at(4, 9, 15, 30), false)).toBe('9 April 2026');
    });

    it('shows the weekday, the date and the hours of an event on one day', () => {
      expect(formatRange(at(11, 18, 13, 30), at(11, 18, 15))).toBe(
        'Wednesday, 18 November 2026, 13:30–15:00'
      );
    });

    it('leaves out the time of an event that lasts the whole day', () => {
      expect(formatRange(at(11, 18))).toBe('Wednesday, 18 November 2026');
    });

    it('joins the days of an event over several days in the same month', () => {
      expect(formatRange(at(10, 17), at(10, 19))).toBe('17–19 October 2026');
    });

    it('names both months of an event over the end of a month', () => {
      expect(formatRange(at(9, 30), at(10, 2))).toBe(
        '30 September – 2 October 2026'
      );
    });
  });

  it('shows the Swiss time of a moment saved in UTC', () => {
    // 12:30 UTC is 13:30 in Switzerland in winter
    expect(format(new Date('2026-11-18T12:30:00Z'))).toBe(
      '18. November 2026 um 13:30'
    );
  });

  it('takes midnight in Switzerland as a whole day', () => {
    // Midnight in Switzerland in summer is 22:00 UTC of the day before
    expect(formatRange(new Date('2026-10-16T22:00:00Z'))).toBe(
      'Samstag, 17. Oktober 2026'
    );
  });

  it('knows whether a date has no time of day', () => {
    expect(isMidnight(at(11, 18))).toBe(true);
    expect(isMidnight(at(11, 18, 0, 30))).toBe(false);
    expect(isMidnight(at(11, 18, 13))).toBe(false);
  });
});
