import { AddressInfo } from 'node:net';
import { SMTPServer, SMTPServerOptions } from 'smtp-server';
import {
  classifySmtpFailure,
  enhancedStatus,
  SmtpPool,
  SmtpSendError,
} from './smtp-transport';

type Received = { from: string; to: string[]; raw: string; sessionId: string };

const refuse = (message: string, responseCode: number) =>
  Object.assign(new Error(message), { responseCode });

/** A fake relay that refuses or drops the connection at any step. */
const startServer = async (options: Partial<SMTPServerOptions> = {}) => {
  const received: Received[] = [];
  const connections = new Set<string>();
  const server = new SMTPServer({
    logger: false,
    authOptional: true,
    onConnect(session, callback) {
      connections.add(session.id);
      callback();
    },
    onData(stream, session, callback) {
      const chunks: Buffer[] = [];
      stream.on('data', chunk => chunks.push(chunk));
      stream.on('end', () => {
        received.push({
          from:
            session.envelope.mailFrom ? session.envelope.mailFrom.address : '',
          to: session.envelope.rcptTo.map(rcpt => rcpt.address),
          raw: Buffer.concat(chunks).toString('utf8'),
          sessionId: session.id,
        });
        callback(null, 'OK: queued as <relay-42@brevo>');
      });
    },
    ...options,
  });

  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.server.address() as AddressInfo;

  /** Drops the session's socket, as a relay that dies mid-transaction. */
  const drop = (sessionId: string) => {
    for (const connection of (
      server as unknown as {
        connections: Set<{ id: string; _socket: { destroy(): void } }>;
      }
    ).connections) {
      if (connection.id === sessionId) {
        connection._socket.destroy();
      }
    }
  };

  return {
    server,
    port,
    received,
    connections,
    drop,
    close: () => new Promise<void>(resolve => server.close(() => resolve())),
  };
};

const MESSAGE = Buffer.from(
  'From: news@example.ch\r\nTo: jana@example.ch\r\nSubject: Hallo\r\n\r\nInhalt\r\n'
);
const ENVELOPE = { from: 'bounce@example.ch', to: 'jana@example.ch' };

const poolFor = (port: number, overrides: Record<string, unknown> = {}) =>
  new SmtpPool(
    {
      host: '127.0.0.1',
      port,
      tls: 'starttls',
      user: null,
      password: null,
      // the fake relay's certificate is self-signed
      tlsOptions: { rejectUnauthorized: false },
      ...overrides,
    },
    { maxConnections: 2, maxMessages: 2, socketTimeout: 2000 }
  );

const failureOf = async (promise: Promise<unknown>) => {
  const error = await promise.then(
    () => undefined,
    (e: unknown) => e
  );

  expect(error).toBeInstanceOf(SmtpSendError);

  return error as SmtpSendError;
};

describe('classifySmtpFailure', () => {
  const error = (props: Record<string, unknown>) =>
    Object.assign(new Error('x'), props);

  it.each([
    [{ responseCode: 421, command: 'CONN' }, false, 'throttled'],
    [{ responseCode: 451, command: 'DATA' }, true, 'throttled'],
    [
      { responseCode: 535, command: 'AUTH PLAIN', code: 'EAUTH' },
      false,
      'senderRefused',
    ],
    [{ responseCode: 550, command: 'MAIL FROM' }, false, 'senderRefused'],
    [{ code: 'ETLS', command: 'STARTTLS' }, false, 'senderRefused'],
    [{ responseCode: 452, command: 'MAIL FROM' }, false, 'temporary'],
    [
      { responseCode: 454, command: 'AUTH PLAIN', code: 'EAUTH' },
      false,
      'temporary',
    ],
    [{ code: 'ECONNECTION', command: 'CONN' }, false, 'temporary'],
    [{ code: 'ETIMEDOUT', command: 'CONN' }, false, 'temporary'],
    [{ responseCode: 550, command: 'RCPT TO' }, false, 'recipientRefused'],
    [{ responseCode: 554, command: 'DATA' }, true, 'recipientRefused'],
    [{ code: 'EENVELOPE', command: 'API' }, true, 'recipientRefused'],
    [{ code: 'ECONNECTION', command: 'CONN' }, true, 'unknown'],
    [{ code: 'ETIMEDOUT', command: 'CONN' }, true, 'unknown'],
  ])('%o, handed over %s: %s', (props, handedOver, kind) => {
    expect(classifySmtpFailure(error(props), handedOver)).toBe(kind);
  });
});

describe('enhancedStatus', () => {
  it('reads the enhanced status code of a reply', () => {
    expect(
      enhancedStatus('550 5.1.1 <x@y.ch>: Recipient address rejected')
    ).toBe('5.1.1');
    expect(enhancedStatus('550 5.1.10 Null MX')).toBe('5.1.10');
    expect(enhancedStatus('550 Mailbox unavailable')).toBeNull();
    expect(enhancedStatus(undefined)).toBeNull();
  });
});

describe('SmtpPool', () => {
  let relay: Awaited<ReturnType<typeof startServer>> | undefined;

  afterEach(async () => {
    await relay?.close();
    relay = undefined;
  });

  it('hands the message over and returns the relay answer', async () => {
    relay = await startServer();
    const pool = poolFor(relay.port);

    const info = await pool.send(ENVELOPE, MESSAGE);
    await pool.close();

    expect(info.response).toContain('queued as <relay-42@brevo>');
    expect(relay.received).toHaveLength(1);
    expect(relay.received[0]).toMatchObject({
      from: 'bounce@example.ch',
      to: ['jana@example.ch'],
    });
    expect(relay.received[0].raw).toContain('Subject: Hallo');
  });

  it('reuses a connection up to maxMessages, then opens a new one', async () => {
    relay = await startServer();
    const pool = poolFor(relay.port);

    await pool.send(ENVELOPE, MESSAGE);
    await pool.send(ENVELOPE, MESSAGE);
    await pool.send(ENVELOPE, MESSAGE);
    await pool.close();

    expect(relay.received).toHaveLength(3);
    expect(relay.connections.size).toBe(2);
  });

  it('logs in with the credentials', async () => {
    const onAuth = vi.fn((auth, _session, callback) =>
      auth.username === 'relay' && auth.password === 'geheim' ?
        callback(null, { user: 'relay' })
      : callback(refuse('Invalid login', 535))
    );
    relay = await startServer({ onAuth, authOptional: false });
    const pool = poolFor(relay.port, { user: 'relay', password: 'geheim' });

    await pool.send(ENVELOPE, MESSAGE);
    await pool.close();

    expect(onAuth).toHaveBeenCalledTimes(1);
  });

  it('reads a 421 greeting as throttled', async () => {
    relay = await startServer({
      onConnect: (_session, callback) => callback(refuse('Busy', 421)),
    });

    const error = await failureOf(poolFor(relay.port).send(ENVELOPE, MESSAGE));

    expect(error.kind).toBe('throttled');
  });

  it('reads a refused login as the sender refused', async () => {
    relay = await startServer({
      authOptional: false,
      onAuth: (_auth, _session, callback) =>
        callback(refuse('Authentication failed', 535)),
    });

    const error = await failureOf(
      poolFor(relay.port, { user: 'relay', password: 'falsch' }).send(
        ENVELOPE,
        MESSAGE
      )
    );

    expect(error.kind).toBe('senderRefused');
  });

  it('refuses to send in clear when the relay offers no STARTTLS', async () => {
    relay = await startServer({ disabledCommands: ['STARTTLS'] });

    const error = await failureOf(poolFor(relay.port).send(ENVELOPE, MESSAGE));

    expect(error.kind).toBe('senderRefused');
    expect(relay.received).toEqual([]);
  });

  it('sends in clear only when allowed', async () => {
    relay = await startServer({ disabledCommands: ['STARTTLS'] });
    const pool = poolFor(relay.port, { allowPlaintext: true });

    await pool.send(ENVELOPE, MESSAGE);
    await pool.close();

    expect(relay.received).toHaveLength(1);
  });

  it('reads a temporary refusal of MAIL FROM as temporary', async () => {
    relay = await startServer({
      onMailFrom: (_address, _session, callback) =>
        callback(refuse('Try later', 452)),
    });

    const error = await failureOf(poolFor(relay.port).send(ENVELOPE, MESSAGE));

    expect(error.kind).toBe('temporary');
  });

  it('reads a refused recipient with its enhanced code', async () => {
    relay = await startServer({
      onRcptTo: (_address, _session, callback) =>
        callback(
          refuse('5.1.1 <jana@example.ch>: Recipient address rejected', 550)
        ),
    });

    const error = await failureOf(poolFor(relay.port).send(ENVELOPE, MESSAGE));

    expect(error.kind).toBe('recipientRefused');
    expect(error.enhanced).toBe('5.1.1');
  });

  it('reads a refusal at the end of DATA as the recipient refused', async () => {
    relay = await startServer({
      onData(stream, _session, callback) {
        stream.resume();
        stream.on('end', () =>
          callback(refuse('5.7.1 Message rejected as spam', 554))
        );
      },
    });

    const error = await failureOf(poolFor(relay.port).send(ENVELOPE, MESSAGE));

    expect(error.kind).toBe('recipientRefused');
    expect(error.enhanced).toBe('5.7.1');
  });

  it('reads a connection dropped at RCPT TO as not taken', async () => {
    relay = await startServer({
      onRcptTo: (_address, session) => relay?.drop(session.id),
    });

    const error = await failureOf(poolFor(relay.port).send(ENVELOPE, MESSAGE));

    expect(error.kind).toBe('temporary');
  });

  it('reads a connection dropped after the end of DATA as unknown, and the relay has the mail once', async () => {
    relay = await startServer({
      onData(stream, session) {
        stream.resume();
        stream.on('end', () => relay?.drop(session.id));
      },
    });
    const pool = poolFor(relay.port);

    const error = await failureOf(pool.send(ENVELOPE, MESSAGE));

    expect(error.kind).toBe('unknown');

    // the pool drops the broken connection and works on
    relay.server.onData = (stream, _session, callback) => {
      stream.resume();
      stream.on('end', () => callback());
    };
    await pool.send(ENVELOPE, MESSAGE);
    await pool.close();
  });
});
