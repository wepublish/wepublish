import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { PrismaClient, SettingNewsletterSender } from '@prisma/client';
import { SecretCrypto } from '@wepublish/settings/api';
import { isTestEnvironment } from '@wepublish/utils/api';
import SMTPConnection from 'nodemailer/lib/smtp-connection';
import { MAIL_CONCURRENCY } from '../queue/newsletter-queue.constants';
import { SmtpPool, SmtpSendError, SmtpSettings } from './smtp-transport';

const MAX_MESSAGES_PER_CONNECTION = 100;

/** A sender problem: every mail would fail the same way, so the send pauses. */
const senderProblem = (message: string) =>
  new SmtpSendError('senderRefused', new Error(message));

/**
 * Plaintext SMTP only for a local relay without TLS (Mailpit), and never in
 * production: `APP_ENVIRONMENT` must say test and the variable must be set.
 */
const allowsPlaintext = () =>
  isTestEnvironment() &&
  process.env['NEWSLETTER_SMTP_ALLOW_PLAINTEXT'] === 'true';

/**
 * The process's SMTP pool (P8, §6.4), built from `SettingNewsletterSender` and
 * rebuilt when the sender's `modifiedAt` changes. A missing sender or a
 * password that cannot be decrypted is a sender refusal: the send pauses
 * until someone fixes the settings.
 */
@Injectable()
export class NewsletterTransport implements OnModuleDestroy {
  private current: { key: string; pool: SmtpPool } | null = null;

  constructor(private prisma: PrismaClient) {}

  async send(
    envelope: { from: string; to: string },
    raw: Buffer
  ): Promise<SMTPConnection.SentMessageInfo> {
    return (await this.pool()).send(envelope, raw);
  }

  async onModuleDestroy() {
    const current = this.current;
    this.current = null;
    await current?.pool.close();
  }

  private async pool() {
    const sender = await this.prisma.settingNewsletterSender.findFirst({
      orderBy: { createdAt: 'asc' },
    });

    if (!sender) {
      throw senderProblem('Es ist kein Absender für Newsletter eingerichtet');
    }

    const plaintext = allowsPlaintext();
    const key = `${sender.id}:${sender.modifiedAt.toISOString()}:${plaintext}`;

    if (this.current?.key === key) {
      return this.current.pool;
    }

    const pool = new SmtpPool(this.settings(sender, plaintext), {
      maxConnections: MAIL_CONCURRENCY,
      maxMessages: MAX_MESSAGES_PER_CONNECTION,
      connectionTimeout: 30_000,
      greetingTimeout: 30_000,
      socketTimeout: 60_000,
    });

    // Another job may have built the same pool while this one read the sender.
    if (this.current?.key === key) {
      await pool.close();
      return this.current.pool;
    }

    const previous = this.current;
    this.current = { key, pool };
    // Mails in flight on the old pool finish; it takes no new ones.
    await previous?.pool.close();

    return pool;
  }

  private settings(
    sender: SettingNewsletterSender,
    allowPlaintext: boolean
  ): SmtpSettings {
    let password: string | null = null;

    if (sender.smtpPassword) {
      try {
        password = new SecretCrypto().decrypt(sender.smtpPassword);
      } catch {
        throw senderProblem(
          'Das SMTP-Passwort lässt sich nicht entschlüsseln. Bitte neu eingeben.'
        );
      }
    }

    return {
      host: sender.smtpHost,
      port: sender.smtpPort,
      tls: sender.smtpTls,
      user: sender.smtpUser || null,
      password,
      allowPlaintext,
    };
  }
}
