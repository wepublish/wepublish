import { PrismaClient } from '@prisma/client';
import { SecretCrypto } from '@wepublish/settings/api';
import { NewsletterSenderService } from './newsletter-sender.service';

const INPUT = {
  smtpHost: 'smtp-relay.brevo.com',
  smtpPort: 587,
  smtpTls: 'starttls' as const,
  smtpUser: 'relay@example.ch',
  smtpPassword: 'relay-key',
  fromName: 'Redaktion',
  fromAddress: 'news@example.ch',
  organisationName: 'Verlag AG',
  postalAddress: 'Hauptgasse 1\n3000 Bern',
};

describe('NewsletterSenderService', () => {
  let prisma: {
    settingNewsletterSender: {
      findFirst: ReturnType<typeof vi.fn>;
      create: ReturnType<typeof vi.fn>;
      update: ReturnType<typeof vi.fn>;
    };
  };
  let service: NewsletterSenderService;

  beforeEach(() => {
    vi.stubEnv('APP_SECRET_KEY', 's'.repeat(32));
    prisma = {
      settingNewsletterSender: {
        findFirst: vi.fn(async () => null),
        create: vi.fn(async ({ data }) => ({ id: 'sender-1', ...data })),
        update: vi.fn(async ({ data }) => ({ id: 'sender-1', ...data })),
      },
    };
    service = new NewsletterSenderService(prisma as unknown as PrismaClient);
  });

  afterEach(() => vi.unstubAllEnvs());

  it('stores the secrets encrypted', async () => {
    await service.create({ ...INPUT, webhookSecret: 'hook-secret' });

    const { data } = prisma.settingNewsletterSender.create.mock.calls[0][0];
    const crypto = new SecretCrypto();
    expect(data.smtpPassword).not.toBe('relay-key');
    expect(crypto.decrypt(data.smtpPassword)).toBe('relay-key');
    expect(crypto.decrypt(data.webhookSecret)).toBe('hook-secret');
  });

  it('refuses a second sender: one per medium, changed in place', async () => {
    prisma.settingNewsletterSender.findFirst.mockResolvedValue({
      id: 'sender-1',
    });

    await expect(service.create(INPUT)).rejects.toThrow(
      'Es ist schon ein Absender eingerichtet'
    );
  });

  it('keeps a stored secret when the field comes back empty, and clears it on null', async () => {
    await service.update('sender-1', {
      ...INPUT,
      smtpPassword: '',
      webhookSecret: null,
    });

    const { data } = prisma.settingNewsletterSender.update.mock.calls[0][0];
    expect('smtpPassword' in data).toBe(false);
    expect(data.webhookSecret).toBeNull();
  });

  it.each([
    [{ fromAddress: 'kein-mail' }, 'Die Absenderadresse ist ungültig'],
    [{ replyToAddress: 'auch nicht' }, 'Die Antwortadresse ist ungültig'],
    [{ smtpPort: 0 }, 'Der SMTP-Port muss zwischen 1 und 65535 liegen'],
    [{ organisationName: '  ' }, 'Der Name der Organisation fehlt'],
    [{ postalAddress: '' }, 'Die Postadresse fehlt'],
    [
      { trackingBaseUrl: 'https://news.example.ch/pfad' },
      'Die Tracking-Adresse muss ein Origin wie https://news.example.ch sein',
    ],
    [
      { trackingBaseUrl: 'ftp://news.example.ch' },
      'Die Tracking-Adresse muss ein Origin wie https://news.example.ch sein',
    ],
  ])('refuses %j', async (change, message) => {
    await expect(service.create({ ...INPUT, ...change })).rejects.toThrow(
      message
    );
    expect(prisma.settingNewsletterSender.create).not.toHaveBeenCalled();
  });

  it('keeps a tracking origin without its trailing slash', async () => {
    await service.create({
      ...INPUT,
      trackingBaseUrl: 'https://news.example.ch/',
    });

    const { data } = prisma.settingNewsletterSender.create.mock.calls[0][0];
    expect(data.trackingBaseUrl).toBe('https://news.example.ch');
  });
});
