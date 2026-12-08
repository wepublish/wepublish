import {
  MAX_ATTEMPTS,
  nextAttemptDelayMs,
  parseRetryAfter,
} from './retry-schedule';

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;

describe('nextAttemptDelayMs', () => {
  it('follows the Standard Webhooks schedule after each failed attempt', () => {
    const delays = Array.from({ length: MAX_ATTEMPTS - 1 }, (_, index) =>
      nextAttemptDelayMs(index + 1, { random: () => 0 })
    );

    expect(delays).toEqual([
      5 * SECOND,
      5 * MINUTE,
      30 * MINUTE,
      2 * HOUR,
      5 * HOUR,
      10 * HOUR,
      14 * HOUR,
      20 * HOUR,
      24 * HOUR,
    ]);
  });

  it('gives up after ten attempts', () => {
    expect(MAX_ATTEMPTS).toBe(10);
    expect(nextAttemptDelayMs(10, { random: () => 0 })).toBeNull();
  });

  it('adds up to a fifth of jitter so retries do not arrive in step', () => {
    expect(nextAttemptDelayMs(2, { random: () => 0.5 })).toBe(5.5 * MINUTE);
    expect(nextAttemptDelayMs(2, { random: () => 1 })).toBe(6 * MINUTE);
  });

  it('waits longer when the receiver asks for it', () => {
    expect(
      nextAttemptDelayMs(1, { random: () => 0, retryAfterMs: 90 * SECOND })
    ).toBe(90 * SECOND);
  });

  it('never retries sooner than the schedule, whatever the receiver asks', () => {
    expect(
      nextAttemptDelayMs(2, { random: () => 0, retryAfterMs: SECOND })
    ).toBe(5 * MINUTE);
  });

  it('caps what a receiver may ask for at a day', () => {
    expect(
      nextAttemptDelayMs(1, { random: () => 0, retryAfterMs: 72 * HOUR })
    ).toBe(24 * HOUR);
  });
});

describe('parseRetryAfter', () => {
  const now = new Date('2026-12-08T10:00:00Z');

  it('reads seconds', () => {
    expect(parseRetryAfter('120', now)).toBe(120 * SECOND);
  });

  it('reads an HTTP date', () => {
    expect(parseRetryAfter('Tue, 08 Dec 2026 10:05:00 GMT', now)).toBe(
      5 * MINUTE
    );
  });

  it.each([undefined, null, '', 'soon', '-5', 'Tue, 08 Dec 2026 09:00:00 GMT'])(
    'ignores %s',
    value => {
      expect(parseRetryAfter(value, now)).toBeUndefined();
    }
  );
});
