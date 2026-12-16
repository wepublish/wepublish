import {
  Body,
  Controller,
  Logger,
  Param,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import type { NodeResponse } from '@nestjs/platform-node';
import { PrismaClient } from '@prisma/client';
import { Public } from '@wepublish/authentication/api';
import { SecretCrypto } from '@wepublish/settings/api';
import { parseBrevoEvents, sameSecret } from './brevo-relay';
import { NewsletterRelayEventsService } from './newsletter-relay-events.service';

/**
 * The relay's webhook (§6.8), at `/newsletter-webhooks/:senderId?key=…`.
 *
 * Unlike `mail.webhook.ts` it answers 429 when a write fails: Brevo retries a
 * 429 and drops the event for good on any other answer, and newsletters have
 * no poll to fall back on. Every step is idempotent, so a retry is safe. A
 * payload it cannot use, or an event for an unknown delivery, gets 200.
 */
@Controller('newsletter-webhooks')
export class NewsletterWebhookController {
  private logger = new Logger('NewsletterWebhookController');

  constructor(
    private prisma: PrismaClient,
    private events: NewsletterRelayEventsService
  ) {}

  private async verified(senderId: string, key: string | undefined) {
    const sender = await this.prisma.settingNewsletterSender.findUnique({
      where: { id: senderId },
      select: { id: true, webhookSecret: true },
    });

    if (!sender?.webhookSecret || !key) {
      return false;
    }

    try {
      return sameSecret(key, new SecretCrypto().decrypt(sender.webhookSecret));
    } catch {
      return false;
    }
  }

  @Public()
  @Post(':senderId')
  async receive(
    @Param('senderId') senderId: string,
    @Query('key') key: string | undefined,
    @Body() body: unknown,
    @Res() res: NodeResponse
  ) {
    if (!(await this.verified(senderId, key))) {
      res.status(401).send();
      return;
    }

    try {
      for (const event of parseBrevoEvents(body)) {
        await this.events.apply(event);
      }

      await this.prisma.settingNewsletterSender.update({
        where: { id: senderId },
        data: { lastWebhookAt: new Date() },
      });
    } catch (error) {
      this.logger.error(error);
      res.status(429).send();
      return;
    }

    res.status(200).send();
  }
}
