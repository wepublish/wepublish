import { timeLimit, TookTooLong } from './time-limit';

const timed = (run: () => unknown) => {
  const started = performance.now();
  run();

  return performance.now() - started;
};

describe('timeLimit', () => {
  it('gives back what the work gives back', () => {
    expect(timeLimit(1000)(() => ({ a: 1 }))).toEqual({ a: 1 });
  });

  it('lets an error of the work through as it is', () => {
    class Refused extends Error {}

    expect(() =>
      timeLimit(1000)(() => {
        throw new Refused('no');
      })
    ).toThrow(Refused);
  });

  it.each([
    [
      'a loop',
      () => {
        for (;;);
      },
    ],
    ['a regular expression', () => /^(a+)+$/.test(`${'a'.repeat(60)}b`)],
    [
      'work that catches everything',
      () => {
        try {
          for (;;);
        } catch {
          return 'not stopped';
        }
      },
    ],
  ])('stops %s that does not end', (_, work) => {
    expect(
      timed(() => expect(() => timeLimit(100)(work)).toThrow(TookTooLong))
    ).toBeLessThan(1000);
  });

  it('shares the time between everything done with it', () => {
    const within = timeLimit(150);

    expect(() =>
      within(() => {
        for (;;);
      }, 50)
    ).toThrow(TookTooLong);
    expect(within(() => 1)).toBe(1);
    expect(() =>
      within(() => {
        for (;;);
      })
    ).toThrow(TookTooLong);
    expect(() => within(() => 1)).toThrow(TookTooLong);
  });
});
