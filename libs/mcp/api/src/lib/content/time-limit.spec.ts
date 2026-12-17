import * as vm from 'node:vm';
import { eachInTime, NoTimeLeft, timeLimit, TookTooLong } from './time-limit';

const timed = (run: () => unknown) => {
  const started = performance.now();
  run();

  return performance.now() - started;
};

const endless = () => {
  for (;;);
};

const numbers = (count: number) => Array.from({ length: count }, (_, n) => n);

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
    ['a regular expression', () => /^a*a*a*a*a*$/.test(`${'a'.repeat(1000)}!`)],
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

  it('says when no time was left to begin with', () => {
    const within = timeLimit(50);
    const stopped = (() => {
      try {
        return within(endless);
      } catch (error) {
        return error;
      }
    })();

    expect(stopped).toBeInstanceOf(TookTooLong);
    expect(stopped).not.toBeInstanceOf(NoTimeLeft);
    expect(() => within(() => 1)).toThrow(NoTimeLeft);
  });

  it('has no time left once its time stopped the work, even a moment early', () => {
    const now = vi
      .spyOn(performance, 'now')
      .mockReturnValueOnce(1000)
      .mockReturnValueOnce(1000)
      .mockReturnValueOnce(1048)
      .mockReturnValueOnce(1048);

    try {
      const within = timeLimit(50);

      expect(() => within(endless)).toThrow(TookTooLong);
      expect(() => within(() => 1)).toThrow(NoTimeLeft);
    } finally {
      now.mockRestore();
    }
  });
});

describe('eachInTime', () => {
  it('gives back what the work gives back for each, in order', () => {
    expect(eachInTime(timeLimit(1000), [1, 2, 3], n => n * 2)).toEqual([
      2, 4, 6,
    ]);
  });

  it('does the work for many at once', () => {
    const entered = vi.spyOn(vm.Script.prototype, 'runInContext');

    try {
      expect(eachInTime(timeLimit(1000), numbers(2000), n => n)).toEqual(
        numbers(2000)
      );
      expect(entered.mock.calls.length).toBeLessThanOrEqual(50);
    } finally {
      entered.mockRestore();
    }
  });

  it('gives TookTooLong in place of only the one that does not end', () => {
    const started = performance.now();
    const done = eachInTime(
      timeLimit(5000),
      numbers(120),
      n => (n === 70 ? endless() : n),
      100
    );

    expect(performance.now() - started).toBeLessThan(1000);
    expect(done[70]).toBeInstanceOf(TookTooLong);
    expect(done.filter((_, n) => n !== 70)).toEqual(
      numbers(120).filter(n => n !== 70)
    );
  });

  it('gives each one the whole time it may take on its own', () => {
    const done = eachInTime(
      timeLimit(5000),
      numbers(5),
      n => {
        const until = performance.now() + 60;

        while (performance.now() < until);

        return n;
      },
      100
    );

    expect(done).toEqual(numbers(5));
  });

  it('lets an error of the work through as it is', () => {
    class Refused extends Error {}

    expect(() =>
      eachInTime(timeLimit(1000), numbers(80), n => {
        if (n === 60) {
          throw new Refused('no');
        }

        return n;
      })
    ).toThrow(Refused);
  });

  it('stops when the time is used up', () => {
    const started = performance.now();
    const done = eachInTime(timeLimit(300), numbers(500), endless, 100);

    expect(performance.now() - started).toBeLessThan(1000);
    expect(done).toHaveLength(500);
    expect(done.every(one => one instanceof TookTooLong)).toBe(true);
    expect(done.at(-1)).toBeInstanceOf(NoTimeLeft);
  });
});
