import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { encryptSecrets, SecretCrypto } from '@wepublish/settings/api';
import { NewsletterSenderInput } from './newsletter-sender.model';

const SECRETS = ['smtpPassword', 'webhookSecret'] as const;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const optional = (value: string | null | undefined) =>
  value === undefined ? undefined : value?.trim() || null;

/** `https://news.example.ch`, without a path; null for empty. */
const trackingOrigin = (value: string | null | undefined) => {
  const trimmed = value?.trim();

  if (!trimmed) {
    return value === undefined ? undefined : null;
  }

  try {
    const url = new URL(trimmed);

    if (
      (url.protocol === 'https:' || url.protocol === 'http:') &&
      url.pathname === '/' &&
      !url.search &&
      !url.hash
    ) {
      return url.origin;
    }
  } catch {
    // refused below
  }

  throw new BadRequestException(
    'Die Tracking-Adresse muss ein Origin wie https://news.example.ch sein'
  );
};

/**
 * The newsletter sender (§6.4), one per medium like the mail provider: it is
 * created once and changed in place. Secrets are stored encrypted, and an
 * empty secret field keeps the stored one.
 */
@Injectable()
export class NewsletterSenderService {
  constructor(private prisma: PrismaClient) {}

  get() {
    return this.prisma.settingNewsletterSender.findFirst({
      orderBy: { createdAt: 'asc' },
    });
  }

  async create(input: NewsletterSenderInput) {
    if (await this.get()) {
      throw new BadRequestException(
        'Es ist schon ein Absender eingerichtet. Bitte diesen ändern.'
      );
    }

    return this.prisma.settingNewsletterSender.create({
      data: this.data(input),
    });
  }

  update(id: string, input: NewsletterSenderInput) {
    return this.prisma.settingNewsletterSender.update({
      where: { id },
      data: this.data(input),
    });
  }

  private data(input: NewsletterSenderInput) {
    const required = (value: string, message: string) => {
      if (!value?.trim()) {
        throw new BadRequestException(message);
      }

      return value.trim();
    };

    if (
      !Number.isInteger(input.smtpPort) ||
      input.smtpPort < 1 ||
      input.smtpPort > 65535
    ) {
      throw new BadRequestException(
        'Der SMTP-Port muss zwischen 1 und 65535 liegen'
      );
    }

    const fromAddress = input.fromAddress?.trim();

    if (!fromAddress || !EMAIL.test(fromAddress)) {
      throw new BadRequestException('Die Absenderadresse ist ungültig');
    }

    const replyToAddress = optional(input.replyToAddress);

    if (replyToAddress && !EMAIL.test(replyToAddress)) {
      throw new BadRequestException('Die Antwortadresse ist ungültig');
    }

    const data = {
      name: optional(input.name),
      smtpHost: required(input.smtpHost, 'Der SMTP-Server fehlt'),
      smtpPort: input.smtpPort,
      smtpTls: input.smtpTls,
      smtpUser: optional(input.smtpUser),
      smtpPassword: input.smtpPassword,
      fromName: required(input.fromName, 'Der Absendername fehlt'),
      fromAddress,
      replyToAddress,
      organisationName: required(
        input.organisationName,
        'Der Name der Organisation fehlt'
      ),
      postalAddress: required(input.postalAddress, 'Die Postadresse fehlt'),
      phone: optional(input.phone),
      trackingBaseUrl: trackingOrigin(input.trackingBaseUrl),
      webhookSecret: input.webhookSecret,
    };

    const crypto = new SecretCrypto();

    return encryptSecrets(data, SECRETS, value => crypto.encrypt(value));
  }
}
