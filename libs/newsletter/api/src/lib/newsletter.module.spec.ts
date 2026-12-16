import { BullModule } from '@nestjs/bullmq';
import { DynamicModule, Provider, Type } from '@nestjs/common';
import { NEWSLETTER_QUEUE_STATUS } from '@wepublish/health';
import { NewsletterModule } from './newsletter.module';
import {
  NEWSLETTER_EVIDENCE_QUEUE,
  NEWSLETTER_MAIL_QUEUE,
  NEWSLETTER_PREPARE_QUEUE,
} from './queue/newsletter-queue.constants';
import { NewsletterMailService } from './send/newsletter-mail.service';
import { NewsletterTransport } from './send/newsletter-transport.service';

const CONFIGURED = {
  NEWSLETTER_QUEUE_REDIS_URL: 'redis://bund:secret@queue-redis:6379/0',
  NEWSLETTER_QUEUE_PREFIX: 'bund',
  NEWSLETTER_TRACKING_SECRET: 'k'.repeat(64),
  NEWSLETTER_SEND_RATE_PER_HOUR: '1000',
};

const processorQueues = (module: DynamicModule) =>
  (module.providers ?? [])
    .filter((provider): provider is Type => typeof provider === 'function')
    .map(provider => Reflect.getMetadata('bullmq:processor_metadata', provider))
    .filter(Boolean)
    .map(({ name }) => name);

const hasProvider = (module: DynamicModule, token: Provider) =>
  (module.providers ?? []).includes(token);

describe('NewsletterModule.register', () => {
  it('boots without queue, workers or transport when no queue Redis is set', () => {
    const module = NewsletterModule.register({});

    expect(module.imports ?? []).toEqual([]);
    expect(processorQueues(module)).toEqual([]);
    expect(hasProvider(module, NewsletterMailService)).toBe(false);
    expect(hasProvider(module, NewsletterTransport)).toBe(false);
  });

  it('registers the queues under the medium prefix, and the workers', () => {
    const module = NewsletterModule.register(CONFIGURED);
    const bull = (module.imports as DynamicModule[]).filter(
      imported => imported.module === BullModule
    );

    expect(bull.length).toBeGreaterThan(0);
    expect(processorQueues(module)).toEqual([
      NEWSLETTER_PREPARE_QUEUE,
      NEWSLETTER_MAIL_QUEUE,
      NEWSLETTER_EVIDENCE_QUEUE,
    ]);
    expect(hasProvider(module, NewsletterMailService)).toBe(true);
    expect(hasProvider(module, NewsletterTransport)).toBe(true);
  });

  it('hands the queue status to /health, and only with a queue', () => {
    const configured = NewsletterModule.register(CONFIGURED);

    expect(configured.global).toBe(true);
    expect(configured.exports).toContain(NEWSLETTER_QUEUE_STATUS);
    expect(NewsletterModule.register({}).exports ?? []).not.toContain(
      NEWSLETTER_QUEUE_STATUS
    );
  });

  it('refuses to boot with half a configuration', () => {
    expect(() =>
      NewsletterModule.register({
        NEWSLETTER_QUEUE_REDIS_URL: CONFIGURED.NEWSLETTER_QUEUE_REDIS_URL,
      })
    ).toThrow('NEWSLETTER_QUEUE_PREFIX is required');
  });
});
