import { FeaturesService } from '@wepublish/features/api';
import { setLogger } from '@wepublish/utils/api';
import pino from 'pino';
import { WebhookDeliveryExecutor } from './webhook-delivery-executor';
import {
  MAX_ROUNDS_PER_RUN,
  WebhookDispatcher,
} from './webhook-dispatcher.service';

const flush = () => new Promise(resolve => setImmediate(resolve));

describe('WebhookDispatcher', () => {
  // These specs provoke errors on purpose; keep them out of the output.
  beforeAll(() => setLogger(pino({ level: 'silent' })));
  afterAll(() => setLogger(undefined));

  let runOnce: ReturnType<typeof vi.fn>;
  let isEnabled: ReturnType<typeof vi.fn>;
  let dispatcher: WebhookDispatcher;

  beforeEach(() => {
    runOnce = vi.fn().mockResolvedValue(0);
    isEnabled = vi.fn().mockResolvedValue(true);
    dispatcher = new WebhookDispatcher(
      { runOnce } as unknown as WebhookDeliveryExecutor,
      { isEnabled } as unknown as FeaturesService
    );
  });

  it('runs a round on every tick', async () => {
    await dispatcher.tick();

    expect(isEnabled).toHaveBeenCalledWith('webhooks');
    expect(runOnce).toHaveBeenCalledTimes(1);
  });

  // The kill switch: events stay in the outbox, nothing is sent.
  it('does nothing while the feature is switched off', async () => {
    isEnabled.mockResolvedValue(false);

    await dispatcher.tick();

    expect(runOnce).not.toHaveBeenCalled();
  });

  it('keeps going while there is work, up to a limit', async () => {
    runOnce
      .mockResolvedValueOnce(5)
      .mockResolvedValueOnce(2)
      .mockResolvedValue(0);

    await dispatcher.tick();
    expect(runOnce).toHaveBeenCalledTimes(3);

    runOnce.mockClear().mockResolvedValue(1);
    await dispatcher.tick();
    expect(runOnce).toHaveBeenCalledTimes(MAX_ROUNDS_PER_RUN);
  });

  it('does not run twice at the same time, but runs again for a kick that came in meanwhile', async () => {
    let release!: (count: number) => void;
    runOnce.mockReturnValueOnce(
      new Promise<number>(resolve => (release = resolve))
    );

    const first = dispatcher.tick();
    await flush();
    dispatcher.kick();
    dispatcher.kick();
    await flush();
    expect(runOnce).toHaveBeenCalledTimes(1);

    release(0);
    await first;

    expect(runOnce).toHaveBeenCalledTimes(2);
  });

  it('survives a failing round and runs the next one', async () => {
    runOnce.mockRejectedValueOnce(new Error('connection lost'));

    await expect(dispatcher.tick()).resolves.toBeUndefined();
    await dispatcher.tick();

    expect(runOnce).toHaveBeenCalledTimes(2);
  });

  it('never throws from a kick', async () => {
    isEnabled.mockRejectedValue(new Error('connection lost'));

    expect(() => dispatcher.kick()).not.toThrow();
    await flush();
  });

  describe('on shutdown', () => {
    it('waits for the round that is running', async () => {
      let release!: (count: number) => void;
      runOnce.mockReturnValueOnce(
        new Promise<number>(resolve => (release = resolve))
      );
      void dispatcher.tick();
      await flush();

      let stopped = false;
      const stopping = dispatcher
        .onModuleDestroy()
        .then(() => (stopped = true));
      await flush();
      expect(stopped).toBe(false);

      release(3);
      await stopping;

      expect(stopped).toBe(true);
      expect(runOnce).toHaveBeenCalledTimes(1);
    });

    it('starts nothing new afterwards', async () => {
      await dispatcher.onModuleDestroy();

      await dispatcher.tick();
      dispatcher.kick();
      await flush();

      expect(runOnce).not.toHaveBeenCalled();
    });
  });
});
