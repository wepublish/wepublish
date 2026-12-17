import { createContext, Script } from 'node:vm';

export class TookTooLong extends Error {}

export type TimeLimit = <T>(work: () => T, atMost?: number) => T;

const context = createContext({ work: undefined });
const script = new Script('work()');

const isTimeout = (error: unknown) =>
  (error as { code?: unknown } | null)?.code === 'ERR_SCRIPT_EXECUTION_TIMEOUT';

export const timeLimit = (milliseconds: number): TimeLimit => {
  const end = performance.now() + milliseconds;

  return (work, atMost = Infinity) => {
    const timeout = Math.floor(Math.min(end - performance.now(), atMost));

    if (timeout < 1) {
      throw new TookTooLong();
    }

    context['work'] = work;

    try {
      return script.runInContext(context, { timeout });
    } catch (error) {
      throw isTimeout(error) ? new TookTooLong() : error;
    } finally {
      context['work'] = undefined;
    }
  };
};
