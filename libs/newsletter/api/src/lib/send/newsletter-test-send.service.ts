import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { NewsletterCampaignChannel, PrismaClient } from '@prisma/client';
import {
  evaluateMergeField,
  loadMergeContext,
  NEWSLETTER_MERGE_OPTIONS,
} from '@wepublish/membership/api';
import { NewsletterTokens } from '../tokens/newsletter-token';
import { NEWSLETTER_TOKENS } from '../tokens/newsletter-tokens.provider';
import { MergeScopeSnapshot } from './merge-scope';
import { buildNewsletterMail } from './newsletter-message';
import {
  CompiledTemplates,
  NewsletterSnapshotService,
  SnapshotError,
  snapshotTemplates,
} from './newsletter-snapshot.service';
import { NewsletterTransport } from './newsletter-transport.service';

const MAX_RECIPIENTS = 10;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Test mails (P4): the issue as it would go out, to a few addresses, at any
 * time. They leave no rows, carry no tracking and unsubscribe nobody; the
 * subject starts with «[Test]» (`buildNewsletterMail`). Before the send's
 * compile they show the current document, afterwards the stored snapshot.
 */
@Injectable()
export class NewsletterTestSendService {
  constructor(
    private prisma: PrismaClient,
    private snapshots: NewsletterSnapshotService,
    private transport: NewsletterTransport,
    @Inject(NEWSLETTER_TOKENS) private tokens: NewsletterTokens
  ) {}

  async send(
    campaignId: string,
    emails: string[],
    asUserId?: string | null
  ): Promise<string[]> {
    const recipients = [
      ...new Set(
        emails.map(email => email.trim().toLowerCase()).filter(Boolean)
      ),
    ];

    if (!recipients.length) {
      throw new BadRequestException('Bitte mindestens eine Adresse angeben.');
    }

    if (recipients.length > MAX_RECIPIENTS) {
      throw new BadRequestException(
        `Höchstens ${MAX_RECIPIENTS} Adressen pro Testversand.`
      );
    }

    const invalid = recipients.find(email => !EMAIL.test(email));

    if (invalid) {
      throw new BadRequestException(`Ungültige Adresse: ${invalid}`);
    }

    const campaign = await this.prisma.newsletterCampaign.findUnique({
      where: { id: campaignId },
      include: { links: { select: { position: true, url: true } } },
    });

    if (!campaign) {
      throw new BadRequestException('Kampagne nicht gefunden');
    }

    if (campaign.channel !== NewsletterCampaignChannel.smtp) {
      throw new BadRequestException(
        'Diese Kampagne wird über Mailchimp versandt: Mailchimp hat seinen eigenen Testversand.'
      );
    }

    if (!campaign.listId) {
      throw new BadRequestException('Die Kampagne hat keine Liste.');
    }

    const issue = await this.issue(campaign);
    const reader = await this.reader(issue.scope, campaign.listId, asUserId);
    const now = new Date();

    for (const email of recipients) {
      const mail = await buildNewsletterMail({
        ...issue,
        ...reader,
        campaignId,
        delivery: null,
        email,
        tokens: this.tokens,
        medium: '',
        trackOpens: false,
        trackClicks: false,
        now,
      });

      try {
        await this.transport.send(mail.envelope, mail.raw);
      } catch (error) {
        throw new BadRequestException(
          `Testversand an ${email} fehlgeschlagen: ${
            error instanceof Error ? error.message : String(error)
          }`
        );
      }
    }

    return recipients;
  }

  private async issue(campaign: {
    id: string;
    title: string;
    document: unknown;
    listId: string | null;
    subject: string | null;
    html: string | null;
    text: string | null;
    mergeScope: unknown;
    compiledAt: Date | null;
    trackOpens: boolean | null;
    trackClicks: boolean | null;
    utmCampaign: string | null;
    links: { position: number; url: string }[];
  }): Promise<{
    scope: MergeScopeSnapshot;
    templates: CompiledTemplates;
    links: Map<number, string>;
  }> {
    if (campaign.compiledAt && campaign.html != null && campaign.mergeScope) {
      return {
        scope: campaign.mergeScope as MergeScopeSnapshot,
        templates: snapshotTemplates({
          subject: campaign.subject ?? campaign.title,
          html: campaign.html,
          text: campaign.text ?? '',
        }),
        links: new Map(campaign.links.map(link => [link.position, link.url])),
      };
    }

    try {
      const snapshot = await this.snapshots.compile({
        ...campaign,
        // Test mails are never tracked.
        trackOpens: false,
        trackClicks: false,
      });

      return {
        scope: snapshot.scope,
        templates: snapshotTemplates(snapshot),
        links: new Map(snapshot.links.map(link => [link.position, link.url])),
      };
    } catch (error) {
      if (error instanceof SnapshotError) {
        throw new BadRequestException(error.message);
      }

      throw error;
    }
  }

  /**
   * One reader's values, or none: the fallbacks. Without a reader the test
   * mail reads as for a subscriber of the campaign's list and no other.
   */
  private async reader(
    scope: MergeScopeSnapshot,
    listId: string,
    asUserId?: string | null
  ) {
    if (!asUserId) {
      return { values: {}, listIds: new Set([listId]) };
    }

    const [context, subscriptions] = await Promise.all([
      loadMergeContext(this.prisma, asUserId),
      this.prisma.newsletterSubscriber.findMany({
        where: {
          userId: asUserId,
          confirmedAt: { not: null },
          unsubscribedAt: null,
        },
        select: { listId: true },
      }),
    ]);

    if (!context) {
      throw new BadRequestException('Person nicht gefunden');
    }

    return {
      values: Object.fromEntries(
        scope.definitions.map(({ tag, expression }) => [
          tag,
          evaluateMergeField(expression, context, NEWSLETTER_MERGE_OPTIONS),
        ])
      ),
      listIds: new Set(subscriptions.map(subscription => subscription.listId)),
    };
  }
}
