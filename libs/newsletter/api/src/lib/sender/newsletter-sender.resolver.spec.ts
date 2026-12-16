import { NewsletterQueues } from '../queue/newsletter-queues';
import { NewsletterSenderResolver } from './newsletter-sender.resolver';
import { NewsletterSenderService } from './newsletter-sender.service';

const setup = ({
  sender = { id: 's1' } as object | null,
  queue = true,
} = {}) => {
  const senders = { get: vi.fn(async () => sender) };
  const queues = { available: queue };

  return new NewsletterSenderResolver(
    senders as unknown as NewsletterSenderService,
    queues as unknown as NewsletterQueues,
    'https://api.example.ch'
  );
};

describe('NewsletterSenderResolver', () => {
  it('says whether each secret is stored, never the secret', () => {
    const resolver = setup();

    expect(resolver.isSmtpPasswordSet({ smtpPassword: 'v1.x' } as never)).toBe(
      true
    );
    expect(resolver.isSmtpPasswordSet({ smtpPassword: null } as never)).toBe(
      false
    );
    expect(resolver.isWebhookSecretSet({ webhookSecret: '' } as never)).toBe(
      false
    );
  });

  it('names the webhook URL to register at the relay, without its key', () => {
    expect(setup().webhookUrl({ id: 's1' } as never)).toBe(
      'https://api.example.ch/newsletter-webhooks/s1?key='
    );
  });

  it.each([
    [{}, true],
    [{ sender: null }, false],
    [{ queue: false }, false],
  ])(
    'answers newsletterSmtpAvailable for %j with %s',
    async (options, expected) => {
      await expect(setup(options).newsletterSmtpAvailable()).resolves.toBe(
        expected
      );
    }
  );
});
