import { AddressInfo } from 'node:net';
import { PrismaClient } from '@prisma/client';
import { SecretCrypto } from '@wepublish/settings/api';
import { SMTPServer } from 'smtp-server';
import { NewsletterTransport } from './newsletter-transport.service';
import { SmtpSendError } from './smtp-transport';

const MESSAGE = Buffer.from(
  'From: news@example.ch\r\nTo: jana@example.ch\r\nSubject: Hallo\r\n\r\nInhalt\r\n'
);
const ENVELOPE = { from: 'news@example.ch', to: 'jana@example.ch' };

/** A plaintext relay, as Mailpit is in the devcontainer. */
const startRelay = async () => {
  const sessions: { user?: string; password?: string }[] = [];
  const connections: string[] = [];
  const server = new SMTPServer({
    logger: false,
    disabledCommands: ['STARTTLS'],
    allowInsecureAuth: true,
    authOptional: true,
    onConnect(session, callback) {
      connections.push(session.id);
      callback();
    },
    onAuth(auth, _session, callback) {
      sessions.push({ user: auth.username, password: auth.password });
      callback(null, { user: auth.username });
    },
    onData(stream, _session, callback) {
      stream.resume();
      stream.on('end', () => callback(null, 'OK: queued as <relay-7@brevo>'));
    },
  });

  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));

  return {
    port: (server.server.address() as AddressInfo).port,
    sessions,
    connections,
    close: () => new Promise<void>(resolve => server.close(() => resolve())),
  };
};

describe('NewsletterTransport', () => {
  let relay: Awaited<ReturnType<typeof startRelay>>;
  let sender: Record<string, unknown> | null;
  let transport: NewsletterTransport;

  beforeEach(async () => {
    vi.stubEnv('APP_SECRET_KEY', 's'.repeat(32));
    vi.stubEnv('APP_ENVIRONMENT', 'local');
    vi.stubEnv('NEWSLETTER_SMTP_ALLOW_PLAINTEXT', 'true');
    relay = await startRelay();
    sender = {
      id: 'sender',
      modifiedAt: new Date('2026-12-01T00:00:00Z'),
      smtpHost: '127.0.0.1',
      smtpPort: relay.port,
      smtpTls: 'starttls',
      smtpUser: 'relay-user',
      smtpPassword: new SecretCrypto().encrypt('relay-secret'),
    };
    const prisma = {
      settingNewsletterSender: { findFirst: vi.fn(async () => sender) },
    };
    transport = new NewsletterTransport(prisma as unknown as PrismaClient);
  });

  afterEach(async () => {
    await transport.onModuleDestroy();
    await relay.close();
    vi.unstubAllEnvs();
  });

  it('logs in with the decrypted password and keeps its connection', async () => {
    const first = await transport.send(ENVELOPE, MESSAGE);
    await transport.send(ENVELOPE, MESSAGE);

    expect(first.response).toContain('queued as <relay-7@brevo>');
    expect(relay.sessions).toEqual([
      { user: 'relay-user', password: 'relay-secret' },
    ]);
    expect(relay.connections).toHaveLength(1);
  });

  it('builds a new pool once the sender settings changed', async () => {
    await transport.send(ENVELOPE, MESSAGE);
    sender = { ...sender, modifiedAt: new Date('2026-12-02T00:00:00Z') };

    await transport.send(ENVELOPE, MESSAGE);

    expect(relay.connections).toHaveLength(2);
  });

  it('refuses the sender while none is set up', async () => {
    sender = null;

    await expect(transport.send(ENVELOPE, MESSAGE)).rejects.toMatchObject({
      kind: 'senderRefused',
      message: 'Es ist kein Absender für Newsletter eingerichtet',
    });
  });

  it('never sends in clear in production, whatever the variable says', async () => {
    vi.stubEnv('APP_ENVIRONMENT', 'production');

    const error = await transport.send(ENVELOPE, MESSAGE).catch(e => e);

    expect(error).toBeInstanceOf(SmtpSendError);
    expect(error.kind).toBe('senderRefused');
  });

  it('refuses a password it cannot decrypt as a sender problem', async () => {
    sender = { ...sender, smtpPassword: 'garbage' };

    await expect(transport.send(ENVELOPE, MESSAGE)).rejects.toMatchObject({
      kind: 'senderRefused',
    });
  });
});
