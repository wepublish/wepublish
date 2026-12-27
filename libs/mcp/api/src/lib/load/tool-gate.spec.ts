import { OperationRefused } from '../graphql/operation-guard';
import { BUSY, LoadRefused } from './limits';
import { GATE_WAIT_MS, ToolGate } from './tool-gate';

const logger = { warn: vi.fn() };

const gate = (overrides = {}) =>
  new ToolGate({ total: 2, perUser: 1, holdMs: 60_000, ...overrides }, logger);

const settled = async (promise: Promise<unknown>) => {
  let done = false;
  void promise.then(
    () => (done = true),
    () => (done = true)
  );
  await vi.advanceTimersByTimeAsync(0);

  return done;
};

describe('ToolGate', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    logger.warn.mockClear();
  });
  afterEach(() => void vi.useRealTimers());

  it('waits 10 s at most', () => {
    expect(GATE_WAIT_MS).toBe(10_000);
  });

  it('lets one person run so many calls at once and the next one in when one ends', async () => {
    const instance = gate();
    const leave = await instance.enter('ada');
    const next = instance.enter('ada');

    expect(await settled(next)).toBe(false);
    leave();
    expect(await settled(next)).toBe(true);
  });

  it('lets others in while one person waits, up to the total', async () => {
    const instance = gate();
    await instance.enter('ada');
    void instance.enter('ada').catch(() => undefined);

    expect(await settled(instance.enter('bob'))).toBe(true);
    expect(await settled(instance.enter('eve'))).toBe(false);
  });

  it('refuses after waiting, saying that nothing was done and what to do', async () => {
    const instance = gate();
    await instance.enter('ada');
    const next = instance.enter('ada');
    const outcome = next.catch(error => error);

    await vi.advanceTimersByTimeAsync(GATE_WAIT_MS - 1);
    expect(await settled(next)).toBe(false);
    await vi.advanceTimersByTimeAsync(1);

    const error = await outcome;
    expect(error).toBeInstanceOf(LoadRefused);
    expect(error.message).toBe(BUSY);
    expect(BUSY).toBe(
      'Too much is running at the moment; nothing was done. Wait a moment, then try again.'
    );
  });

  it('drops a waiting call once its request is cancelled, and does not call that busy', async () => {
    const instance = gate();
    const abort = new AbortController();
    await instance.enter('ada');
    const outcome = instance.enter('ada', abort.signal).catch(error => error);

    expect(instance.occupancy).toEqual({ running: 1, waiting: 1, capacity: 2 });
    abort.abort();

    const error = await outcome;
    expect(error).toBeInstanceOf(OperationRefused);
    expect(error).not.toBeInstanceOf(LoadRefused);
    expect(instance.occupancy).toEqual({ running: 1, waiting: 0, capacity: 2 });
  });

  it('does not let a cancelled request in, even when there is room', async () => {
    const abort = new AbortController();
    abort.abort();

    await expect(gate().enter('ada', abort.signal)).rejects.not.toBeInstanceOf(
      LoadRefused
    );
  });

  it('takes the slot back from a call that never ends and says so in the log', async () => {
    const instance = gate({ total: 1 });
    await instance.enter('ada');
    const next = instance.enter('bob');

    await vi.advanceTimersByTimeAsync(9_000);
    expect(await settled(next)).toBe(false);
    expect(logger.warn).not.toHaveBeenCalled();

    vi.useRealTimers();
    vi.useFakeTimers();
    const hold = gate({ total: 1, holdMs: 5_000 });
    await hold.enter('ada');
    const waiting = hold.enter('bob');
    await vi.advanceTimersByTimeAsync(5_000);

    expect(await settled(waiting)).toBe(true);
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringMatching(/longer than 5000 ms/)
    );
  });
});
