import { fromZonedTime } from 'date-fns-tz';
import { afterAll, beforeAll } from 'vitest';

/**
 * A moment given as Swiss wall-clock time ("2026-06-03T17:40"), the same in
 * whatever time zone the tests run.
 */
export const swissTime = (wallClock: string) =>
  fromZonedTime(wallClock, 'Europe/Zurich');

/**
 * Runs the tests of the file as on a computer in another time zone (servers
 * often run in UTC), to check that the site still shows Swiss times.
 */
export const runInTimeZone = (timeZone: string) => {
  const before = process.env['TZ'];

  beforeAll(() => {
    process.env['TZ'] = timeZone;
  });

  afterAll(() => {
    if (before === undefined) {
      delete process.env['TZ'];
    } else {
      process.env['TZ'] = before;
    }
  });
};
