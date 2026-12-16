import { readNewsletterQueueConfig } from './newsletter-queue.config';

const SECRET = 's'.repeat(32);

describe('readNewsletterQueueConfig', () => {
  it('is off without a queue URL', () => {
    expect(readNewsletterQueueConfig({})).toBeNull();
  });

  it('reads the queue, the prefix, the rate and the keys', () => {
    const config = readNewsletterQueueConfig({
      NEWSLETTER_QUEUE_REDIS_URL: 'redis://local:local@queue-redis:6379/0',
      NEWSLETTER_QUEUE_PREFIX: 'local',
      NEWSLETTER_SEND_RATE_PER_HOUR: '1000',
      NEWSLETTER_TRACKING_SECRET: SECRET,
    });

    expect(config).toMatchObject({
      url: 'redis://local:local@queue-redis:6379/0',
      prefix: 'local',
      ratePerHour: 1000,
    });
    expect(config?.keys.size).toBe(1);
  });

  it('sends 100 an hour unless told otherwise', () => {
    expect(
      readNewsletterQueueConfig({
        NEWSLETTER_QUEUE_REDIS_URL: 'redis://x',
        NEWSLETTER_QUEUE_PREFIX: 'local',
        NEWSLETTER_TRACKING_SECRET: SECRET,
      })?.ratePerHour
    ).toBe(100);
  });

  it.each([
    [
      { NEWSLETTER_TRACKING_SECRET: SECRET },
      'NEWSLETTER_QUEUE_PREFIX is required with NEWSLETTER_QUEUE_REDIS_URL',
    ],
    [
      { NEWSLETTER_QUEUE_PREFIX: 'local' },
      'NEWSLETTER_TRACKING_SECRET is required with NEWSLETTER_QUEUE_REDIS_URL',
    ],
    [
      {
        NEWSLETTER_QUEUE_PREFIX: 'local',
        NEWSLETTER_TRACKING_SECRET: 'short',
      },
      'NEWSLETTER_TRACKING_SECRET must be at least 32 bytes',
    ],
    ...['0', '-5', '1.5', 'viele'].map(rate => [
      {
        NEWSLETTER_QUEUE_PREFIX: 'local',
        NEWSLETTER_TRACKING_SECRET: SECRET,
        NEWSLETTER_SEND_RATE_PER_HOUR: rate,
      },
      `NEWSLETTER_SEND_RATE_PER_HOUR must be a positive integer, not "${rate}"`,
    ]),
  ] as const)('refuses to boot with %j', (env, message) => {
    expect(() =>
      readNewsletterQueueConfig({
        NEWSLETTER_QUEUE_REDIS_URL: 'redis://x',
        ...env,
      })
    ).toThrow(message);
  });
});
