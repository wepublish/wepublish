import { OperationSlots } from './operation-slots';

const slots = (overrides = {}) =>
  new OperationSlots({
    perUser: 2,
    total: 3,
    waitMs: 1000,
    holdMs: 60_000,
    ...overrides,
  });

describe('OperationSlots', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  const settled = async (promise: Promise<unknown>) => {
    let done = false;
    void promise.then(() => (done = true));
    await vi.advanceTimersByTimeAsync(0);

    return done;
  };

  it('gives a person only so many at once, and the next when one is free', async () => {
    const instance = slots();
    const first = await instance.take('ada');
    await instance.take('ada');
    const third = instance.take('ada');

    expect(await settled(third)).toBe(false);
    first?.();
    expect(await settled(third)).toBe(true);
  });

  it('lets others in while one person waits', async () => {
    const instance = slots();
    await instance.take('ada');
    await instance.take('ada');
    void instance.take('ada');

    expect(await settled(instance.take('bob'))).toBe(true);
  });

  it('holds everyone together to the total', async () => {
    const instance = slots();
    const first = await instance.take('ada');
    await instance.take('bob');
    await instance.take('eve');
    const fourth = instance.take('dan');

    expect(await settled(fourth)).toBe(false);
    first?.();
    expect(await settled(fourth)).toBe(true);
  });

  it('gives up waiting after a while and frees nothing twice', async () => {
    const instance = slots({ perUser: 1 });
    const first = await instance.take('ada');
    const second = instance.take('ada');
    await vi.advanceTimersByTimeAsync(1000);

    await expect(second).resolves.toBeUndefined();

    first?.();
    first?.();
    expect(await settled(instance.take('ada'))).toBe(true);
    expect(await settled(instance.take('ada'))).toBe(false);
  });

  it('takes a slot back from work that never ends', async () => {
    const instance = slots({ perUser: 1, waitMs: 120_000 });
    await instance.take('ada');
    const second = instance.take('ada');

    await vi.advanceTimersByTimeAsync(59_000);
    expect(await settled(second)).toBe(false);
    await vi.advanceTimersByTimeAsync(1000);
    expect(await settled(second)).toBe(true);
  });
});
