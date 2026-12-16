/**
 * The newsletter's own SMTP pool (P8, §6.4). It drives nodemailer's
 * `SMTPConnection` itself instead of the pooled transport, because the
 * failure classes of P11 hinge on one fact nodemailer's errors do not carry:
 * whether the relay accepted `DATA` before the connection broke. A socket
 * that closes reads `ECONNECTION`/`CONN` at every step.
 *
 * The message goes in as a stream, and `SMTPConnection` reads it only after
 * `MAIL FROM`, `RCPT TO` and `DATA` were accepted. A broken connection without
 * a reply after that first read may have delivered the mail: `unknown`.
 */
import { Readable } from 'node:stream';
import type { ConnectionOptions } from 'node:tls';
import SMTPConnection from 'nodemailer/lib/smtp-connection';

export type SmtpFailureClass =
  /** A 421/451 reply: the relay wants us slower. Pauses the queue. */
  | 'throttled'
  /** AUTH or MAIL FROM refused, or TLS failed: every mail would fail. */
  | 'senderRefused'
  /** Any other 4xx, or the connection broke before the handover. */
  | 'temporary'
  /** A 5xx to RCPT TO or to the end of DATA. */
  | 'recipientRefused'
  /** No reply once the message was handed over: it may have gone out. */
  | 'unknown';

type SmtpError = Error & {
  code?: string;
  command?: string;
  response?: string;
  responseCode?: number;
};

/** `5.1.1` from `550 5.1.1 <x>: Recipient address rejected`. */
export const enhancedStatus = (response: string | undefined | null) =>
  /\b([245]\.\d{1,3}\.\d{1,3})\b/.exec(response ?? '')?.[1] ?? null;

const SENDER_COMMANDS = /^(AUTH|MAIL FROM|EHLO|HELO|LHLO|STARTTLS)/;

export function classifySmtpFailure(
  error: unknown,
  handedOver: boolean
): SmtpFailureClass {
  const { code, command = '', responseCode } = (error ?? {}) as SmtpError;

  if (code === 'ETLS' || code === 'EREQUIRETLS') {
    return 'senderRefused';
  }

  if (typeof responseCode === 'number') {
    if (responseCode === 421 || responseCode === 451) {
      return 'throttled';
    }

    if (responseCode >= 400 && responseCode < 500) {
      return 'temporary';
    }

    if (responseCode >= 500) {
      return SENDER_COMMANDS.test(command) || code === 'EAUTH' ?
          'senderRefused'
        : 'recipientRefused';
    }
  }

  // Refused by nodemailer before anything was sent, e.g. a malformed address.
  if (command === 'API' && code !== 'ECONNECTION') {
    return code === 'EAUTH' ? 'senderRefused' : 'recipientRefused';
  }

  return handedOver ? 'unknown' : 'temporary';
}

export class SmtpSendError extends Error {
  readonly enhanced: string | null;

  constructor(
    readonly kind: SmtpFailureClass,
    readonly cause: SmtpError
  ) {
    super(
      cause.response ? `${cause.message}: ${cause.response}` : cause.message
    );
    this.name = 'SmtpSendError';
    this.enhanced = enhancedStatus(cause.response);
  }

  get responseCode() {
    return this.cause.responseCode;
  }
}

export interface SmtpSettings {
  host: string;
  port: number;
  /** Never plaintext (§6.4): `starttls` requires it, `implicit` is TLS from the start. */
  tls: 'starttls' | 'implicit';
  user: string | null;
  password: string | null;
  /** Only outside production, for a local relay without TLS (Mailpit). */
  allowPlaintext?: boolean;
  /** For specs against a relay with a self-signed certificate. */
  tlsOptions?: ConnectionOptions;
}

export interface SmtpPoolOptions {
  maxConnections: number;
  maxMessages: number;
  connectionTimeout?: number;
  greetingTimeout?: number;
  socketTimeout?: number;
}

type Slot = {
  connection: SMTPConnection;
  sent: number;
  broken: boolean;
};

export class SmtpPool {
  private idle: Slot[] = [];
  private open = 0;
  private waiting: ((slot: Slot | null) => void)[] = [];
  private closed = false;

  constructor(
    private settings: SmtpSettings,
    private options: SmtpPoolOptions = { maxConnections: 5, maxMessages: 100 }
  ) {}

  private connect(): Promise<Slot> {
    const { settings, options } = this;
    const connection = new SMTPConnection({
      host: settings.host,
      port: settings.port,
      secure: settings.tls === 'implicit',
      requireTLS: settings.tls === 'starttls' && !settings.allowPlaintext,
      ignoreTLS: false,
      opportunisticTLS: !!settings.allowPlaintext,
      tls:
        settings.allowPlaintext ?
          { rejectUnauthorized: false, ...settings.tlsOptions }
        : settings.tlsOptions,
      connectionTimeout: options.connectionTimeout ?? 30_000,
      greetingTimeout: options.greetingTimeout ?? 30_000,
      socketTimeout: options.socketTimeout ?? 60_000,
    } as SMTPConnection.Options);
    const slot: Slot = { connection, sent: 0, broken: false };

    // An idle connection may fail at any time; it is dropped, never thrown.
    connection.on('error', () => {
      slot.broken = true;
    });
    connection.on('end', () => {
      slot.broken = true;
    });

    return new Promise((resolve, reject) => {
      let settled = false;
      const fail = (error: SmtpError) => {
        if (!settled) {
          settled = true;
          slot.broken = true;
          connection.close();
          reject(new SmtpSendError(classifySmtpFailure(error, false), error));
        }
      };

      connection.once('error', fail);
      connection.connect(error => {
        if (error) {
          return fail(error);
        }

        if (!settings.user) {
          settled = true;
          connection.removeListener('error', fail);
          return resolve(slot);
        }

        connection.login(
          { user: settings.user, pass: settings.password ?? '' },
          loginError => {
            if (loginError) {
              return fail(loginError);
            }

            settled = true;
            connection.removeListener('error', fail);
            resolve(slot);
          }
        );
      });
    });
  }

  private async acquire(): Promise<Slot> {
    for (;;) {
      if (this.closed) {
        throw new Error('The SMTP pool is closed');
      }

      const slot = this.idle.pop();

      if (slot && !slot.broken) {
        return slot;
      }

      if (slot) {
        this.discard(slot);
        continue;
      }

      if (this.open < this.options.maxConnections) {
        this.open++;

        try {
          return await this.connect();
        } catch (error) {
          this.open--;
          this.wakeOne(null);
          throw error;
        }
      }

      const handed = await new Promise<Slot | null>(resolve =>
        this.waiting.push(resolve)
      );

      if (handed) {
        return handed;
      }
    }
  }

  private wakeOne(slot: Slot | null) {
    const next = this.waiting.shift();

    if (next) {
      next(slot);
      return true;
    }

    return false;
  }

  private discard(slot: Slot) {
    this.open--;
    slot.broken = true;
    slot.connection.quit();
    slot.connection.close();
    this.wakeOne(null);
  }

  private release(slot: Slot) {
    slot.sent++;

    if (slot.broken || this.closed || slot.sent >= this.options.maxMessages) {
      this.discard(slot);
      return;
    }

    if (!this.wakeOne(slot)) {
      this.idle.push(slot);
    }
  }

  /**
   * Sends one message. Throws `SmtpSendError` with the failure's class;
   * nothing else is thrown for a relay's answer or a broken connection.
   */
  async send(
    envelope: { from: string; to: string },
    message: Buffer
  ): Promise<SMTPConnection.SentMessageInfo> {
    const slot = await this.acquire();

    return new Promise((resolve, reject) => {
      let handedOver = false;
      let done = false;
      const stream = new Readable({
        read() {
          if (!handedOver) {
            handedOver = true;
            this.push(message);
            this.push(null);
          }
        },
      });

      const finish = (
        error: SmtpError | null,
        info?: SMTPConnection.SentMessageInfo
      ) => {
        if (done) {
          return;
        }

        done = true;
        slot.connection.removeListener('error', onError);
        slot.connection.removeListener('end', onEnd);

        if (error) {
          slot.broken = true;
          this.release(slot);
          reject(
            new SmtpSendError(classifySmtpFailure(error, handedOver), error)
          );
        } else {
          this.release(slot);
          resolve(info!);
        }
      };
      const onError = (error: SmtpError) => finish(error);
      const onEnd = () =>
        finish(
          Object.assign(new Error('Connection closed unexpectedly'), {
            code: 'ECONNECTION',
            command: 'CONN',
          })
        );

      slot.connection.on('error', onError);
      slot.connection.once('end', onEnd);
      slot.connection.send(
        { from: envelope.from, to: [envelope.to] },
        stream,
        (error, info) => finish(error ?? null, info)
      );
    });
  }

  async close() {
    this.closed = true;

    for (const slot of this.idle.splice(0)) {
      this.discard(slot);
    }

    for (const waiter of this.waiting.splice(0)) {
      waiter(null);
    }
  }
}
