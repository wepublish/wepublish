import { createContext, Script } from 'node:vm';

export class TookTooLong extends Error {}

export class NoTimeLeft extends TookTooLong {}

export type TimeLimit = <T>(work: () => T, atMost?: number) => T;

const AT_ONCE = 50;
const TIME_AT_ONCE = 50;

const context = createContext({ work: undefined });
const script = new Script('work()');

const isTimeout = (error: unknown) =>
  (error as { code?: unknown } | null)?.code === 'ERR_SCRIPT_EXECUTION_TIMEOUT';

export const timeLimit = (milliseconds: number): TimeLimit => {
  let end = performance.now() + milliseconds;

  return (work, atMost = Infinity) => {
    const left = end - performance.now();
    const timeout = Math.floor(Math.min(left, atMost));

    if (timeout < 1) {
      throw left < 1 ? new NoTimeLeft() : new TookTooLong();
    }

    context['work'] = work;

    try {
      return script.runInContext(context, { timeout });
    } catch (error) {
      if (!isTimeout(error)) {
        throw error;
      }

      if (left < atMost) {
        end = Math.min(end, performance.now());
      }

      throw new TookTooLong();
    } finally {
      context['work'] = undefined;
    }
  };
};

const inTime = <T>(within: TimeLimit, work: () => T, atMost?: number) => {
  try {
    return within(work, atMost);
  } catch (error) {
    if (error instanceof TookTooLong) {
      return error;
    }

    throw error;
  }
};

export const eachInTime = <T, R>(
  within: TimeLimit,
  items: T[],
  work: (item: T) => R,
  atMost = Infinity
): (R | TookTooLong)[] => {
  const done: (R | TookTooLong)[] = [];

  while (done.length < items.length) {
    const from = done.length;
    const stopped = inTime(
      within,
      () => {
        for (const item of items.slice(from, from + AT_ONCE)) {
          done.push(work(item));
        }
      },
      Math.min(TIME_AT_ONCE, atMost)
    );

    if (stopped instanceof TookTooLong && done.length < items.length) {
      const item = items[done.length];

      done.push(inTime(within, () => work(item), atMost));
    }
  }

  return done;
};
