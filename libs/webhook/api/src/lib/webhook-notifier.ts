import { randomUUID } from 'crypto';
import {
  Injectable,
  OnModuleDestroy,
  OnModuleInit,
  Optional,
} from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { WebhookEndpoints, WebhooksEvents } from '@nestjs/webhooks';
import { PrismaClient } from '@prisma/client';
import { MailContext } from '@wepublish/mail/api';
import { CanGetWebhooks, CanManageWebhooks } from '@wepublish/permissions';
import { logger } from '@wepublish/utils/api';
import { activeUsersWhoMay, WebhookRecipient } from './webhook-recipients';

type NotifiedEndpoint = {
  id: string;
  url?: string;
  createdById?: string | null;
};

const DISABLED_BECAUSE = {
  gone: 'The receiver answered 410 Gone: it no longer wants these messages.',
  failing:
    'No message was accepted for five days. Check the receiver, then switch the endpoint on again.',
};

const WHAT = {
  paused: {
    subject: 'Webhook paused',
    lead: 'A webhook was paused and sends nothing until someone resumes it.',
  },
  disabled: {
    subject: 'Webhook switched off',
    lead: 'A webhook was switched off and sends nothing until someone switches it on again.',
  },
};

const escapeHtml = (text: string) =>
  text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');

/**
 * Tells the people behind an endpoint that it stopped sending: a mail to
 * its creator (for an endpoint an integration registered, the creator of
 * the API key) and to the users chosen on the endpoint (`notifyUserIds`).
 * Chosen users only count while they are active and may see webhooks. When
 * nobody is left, everyone who may manage webhooks gets the mail instead.
 *
 * Never throws: a mail that cannot be sent is logged, and the pause or
 * switch-off it reports has happened either way.
 */
@Injectable()
export class WebhookNotifier implements OnModuleInit, OnModuleDestroy {
  private subscription?: { unsubscribe(): void };

  constructor(
    private prisma: PrismaClient,
    private moduleRef: ModuleRef,
    @Optional() private mail?: MailContext,
    @Optional() private events?: WebhooksEvents
  ) {}

  /** `@nestjs/webhooks` switches dead endpoints off itself and says so. */
  onModuleInit() {
    this.subscription = this.events?.events$.subscribe(event => {
      if (event.type === 'endpoint-disabled') {
        void this.endpointDisabled(
          { id: event.endpointId },
          DISABLED_BECAUSE[event.reason]
        );
      }
    });
  }

  onModuleDestroy() {
    this.subscription?.unsubscribe();
  }

  async endpointPaused(endpoint: NotifiedEndpoint, reason: string) {
    logger('webhook').warn(
      { endpointId: endpoint.id, url: endpoint.url, reason },
      'Webhook endpoint paused'
    );

    await this.tell('paused', endpoint, reason);
  }

  async endpointDisabled(endpoint: NotifiedEndpoint, reason: string) {
    logger('webhook').warn(
      { endpointId: endpoint.id, url: endpoint.url, reason },
      'Webhook endpoint disabled'
    );

    await this.tell('disabled', endpoint, reason);
  }

  private async tell(
    what: keyof typeof WHAT,
    endpoint: NotifiedEndpoint,
    reason: string
  ) {
    if (!this.mail) {
      return;
    }

    try {
      const stored = await this.stored(endpoint.id);
      const url = endpoint.url ?? stored?.url ?? endpoint.id;
      const content = this.compose(what, stored?.description || url, url, reason);

      for (const { id, email } of await this.recipients(endpoint.id)) {
        try {
          await this.mail.sendComposedContent({
            content,
            recipient: email,
            mailLogID: randomUUID(),
            data: {},
          });
        } catch (error) {
          logger('webhook').error(
            { err: error, endpointId: endpoint.id, userId: id },
            'The mail about a webhook endpoint could not be sent'
          );
        }
      }
    } catch (error) {
      logger('webhook').error(
        { err: error, endpointId: endpoint.id },
        'The mails about a webhook endpoint could not be prepared'
      );
    }
  }

  /**
   * Looked up when needed: the package's module imports the module this
   * class lives in, so its services cannot be injected here.
   */
  private async stored(id: string) {
    try {
      return await this.moduleRef
        .get(WebhookEndpoints, { strict: false })
        .get(id);
    } catch {
      return null;
    }
  }

  private compose(
    what: keyof typeof WHAT,
    name: string,
    url: string,
    reason: string
  ) {
    const { subject, lead } = WHAT[what];
    const editor = process.env['EDITOR_URL']?.trim().replace(/\/+$/, '');
    const link = editor ? `${editor}/webhooks` : null;

    return {
      subject: `${subject}: ${name}`,
      textContent: [
        lead,
        '',
        `Webhook: ${name}`,
        `Address: ${url}`,
        `Reason: ${reason}`,
        ...(link ? ['', `Webhooks in the editor: ${link}`] : []),
        '',
        'You get this mail because you created the webhook or were chosen to be told about it.',
      ].join('\n'),
      htmlContent: [
        `<p>${escapeHtml(lead)}</p>`,
        '<p>',
        `Webhook: ${escapeHtml(name)}<br>`,
        `Address: ${escapeHtml(url)}<br>`,
        `Reason: ${escapeHtml(reason)}`,
        '</p>',
        ...(link ?
          [`<p><a href="${escapeHtml(link)}">Webhooks in the editor</a></p>`]
        : []),
        '<p>You get this mail because you created the webhook or were chosen to be told about it.</p>',
      ].join('\n'),
    };
  }

  private async recipients(endpointId: string): Promise<WebhookRecipient[]> {
    const settings = await this.prisma.webhookEndpointSettings.findUnique({
      where: { id: endpointId },
      select: { createdById: true, apiTokenId: true, notifyUserIds: true },
    });

    const creatorId =
      settings?.apiTokenId ?
        (
          await this.prisma.apiToken.findUnique({
            where: { id: settings.apiTokenId },
            select: { createdById: true },
          })
        )?.createdById
      : settings?.createdById;
    const chosenIds = settings?.notifyUserIds ?? [];

    const creator =
      creatorId ?
        await this.prisma.user.findUnique({
          where: { id: creatorId },
          select: { id: true, email: true, active: true },
        })
      : null;
    const chosen =
      chosenIds.length ?
        await activeUsersWhoMay(this.prisma, CanGetWebhooks.id, chosenIds)
      : [];
    const told = [
      ...(creator?.active ? [{ id: creator.id, email: creator.email }] : []),
      ...chosen.filter(({ id }) => id !== creatorId),
    ];

    return told.length ? told : (
        activeUsersWhoMay(this.prisma, CanManageWebhooks.id)
      );
  }
}
