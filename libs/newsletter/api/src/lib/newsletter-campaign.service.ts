import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  NewsletterCampaign,
  NewsletterCampaignChannel,
  NewsletterCampaignStatus,
  NewsletterSendStatus,
  Prisma,
  PrismaClient,
} from '@prisma/client';
import {
  describeRequiredTag,
  missingRequiredFooterTags,
  NewsletterDocument,
  newIssueDocument,
  newsletterReport,
} from '@wepublish/newsletter/email';
import { NewsletterMailchimpService } from './newsletter-mailchimp.service';
import { NewsletterMergeService } from './newsletter-merge.service';
import { NewsletterRenderService } from './newsletter-render.service';
import { DocumentError, parseDocument } from './parse';

/**
 * Publishing refused because the issue itself is not publishable — as opposed
 * to malformed (`DocumentError`) or a Mailchimp failure (`MailchimpError`).
 */
export class PublishError extends BadRequestException {}

/** The list view's cap; the archive only ever grows. */
const LIST_LIMIT = 200;

/** While these, the snapshot is being compiled or read: no edit (P7). */
const IN_FLIGHT: NewsletterSendStatus[] = [
  NewsletterSendStatus.preparing,
  NewsletterSendStatus.sending,
  NewsletterSendStatus.paused,
];

/** A campaign that would still go out from the archive. */
const NOT_ARCHIVABLE: NewsletterSendStatus[] = [
  NewsletterSendStatus.scheduled,
  ...IN_FLIGHT,
];

const statusNotIn = (
  statuses: NewsletterSendStatus[]
): Prisma.NewsletterCampaignWhereInput => ({
  OR: [{ sendStatus: null }, { sendStatus: { notIn: statuses } }],
});

/** The large snapshot columns, never needed by a list. */
const SNAPSHOT_OMIT = {
  html: true,
  text: true,
  webHtml: true,
  mergeScope: true,
} as const;

export interface CampaignChanges {
  title?: string;
  document: unknown;
  channel?: NewsletterCampaignChannel;
  /** null clears the list. */
  listId?: string | null;
}

const toCampaign = (
  row: Omit<NewsletterCampaign, keyof typeof SNAPSHOT_OMIT> &
    Partial<NewsletterCampaign>,
  editUrl?: (webId: number) => string
) => {
  // Re-validated on the way out, not just on the way in: a document written by
  // an older build of the editor may hold a block shape this one cannot render,
  // and failing here beats rendering a silently incomplete issue.
  const document = parseDocument(row.document);

  return {
    ...row,
    document,
    blockCount: document.blocks.length,
    mailchimpEditUrl:
      editUrl && row.mailchimpCampaignWebId != null ?
        editUrl(row.mailchimpCampaignWebId)
      : undefined,
  };
};

const asJson = (document: NewsletterDocument) =>
  document as unknown as Prisma.InputJsonValue;

@Injectable()
export class NewsletterCampaignService {
  constructor(
    private prisma: PrismaClient,
    private renderer: NewsletterRenderService,
    private mailchimp: NewsletterMailchimpService,
    private merge: NewsletterMergeService
  ) {}

  async list(includeArchived = false) {
    const [rows, editUrl] = await Promise.all([
      this.prisma.newsletterCampaign.findMany({
        where:
          includeArchived ? {} : { status: NewsletterCampaignStatus.active },
        orderBy: { modifiedAt: 'desc' },
        take: LIST_LIMIT,
        omit: SNAPSHOT_OMIT,
      }),
      this.mailchimp.editUrls(),
    ]);

    return rows.map(row => toCampaign(row, editUrl));
  }

  private async row(id: string) {
    const row = await this.prisma.newsletterCampaign.findUnique({
      where: { id },
    });

    if (!row) {
      throw new NotFoundException('Dieser Newsletter existiert nicht (mehr).');
    }

    return row;
  }

  async get(id: string) {
    const [row, editUrl] = await Promise.all([
      this.row(id),
      this.mailchimp.editUrls(),
    ]);

    return toCampaign(row, editUrl);
  }

  /**
   * A new issue starts from `newIssueDocument` — its title, a placeholder text
   * and the pinned closing block; an editor who wants last week's masthead and
   * rubrics duplicates last week's issue. The document goes through
   * `parseDocument` like any other input.
   */
  async create(
    title: string,
    document?: unknown,
    send: { channel?: NewsletterCampaignChannel; listId?: string | null } = {}
  ) {
    const trimmed = title.trim();

    if (!trimmed) {
      throw new DocumentError('Bitte einen Titel für die Ausgabe angeben.');
    }

    const row = await this.prisma.newsletterCampaign.create({
      data: {
        title: trimmed,
        document: asJson(parseDocument(document ?? newIssueDocument(trimmed))),
        ...send,
      },
    });

    return toCampaign(row);
  }

  /**
   * A copy of the issue's document under a new title, with its channel and
   * list, and nothing of a send: it stays the way to send an issue again. The
   * Mailchimp draft stays with the original: sharing it would let the copy
   * overwrite a draft that may already be scheduled.
   */
  async duplicate(id: string) {
    const original = await this.row(id);

    return this.create(`${original.title} (Kopie)`, original.document, {
      channel: original.channel,
      listId: original.listId,
    });
  }

  /**
   * One conditional write (concurrency rule, §6.4): an edit that races the
   * prepare job either commits before `scheduled → preparing` and is
   * compiled, or is refused. The channel changes only before any schedule
   * and before any push to Mailchimp: a duplicate is the way to change it.
   */
  async update(id: string, changes: CampaignChanges) {
    const parsed = parseDocument(changes.document);
    const existing = await this.row(id);
    const changesChannel =
      changes.channel !== undefined && changes.channel !== existing.channel;

    const where: Prisma.NewsletterCampaignWhereInput = {
      id,
      startedAt: null,
      AND: [
        statusNotIn(IN_FLIGHT),
        changesChannel ? { sendStatus: null, mailchimpCampaignId: null } : {},
      ],
    };

    let count: number;

    try {
      ({ count } = await this.prisma.newsletterCampaign.updateMany({
        where,
        data: {
          title: changes.title?.trim() || existing.title,
          document: asJson(parsed),
          ...(changes.channel !== undefined ?
            { channel: changes.channel }
          : {}),
          ...(changes.listId !== undefined ? { listId: changes.listId } : {}),
        },
      }));
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2003'
      ) {
        throw new BadRequestException('Diese Liste gibt es nicht (mehr).');
      }

      throw error;
    }

    if (!count) {
      const current = await this.row(id);

      if (current.startedAt) {
        throw new BadRequestException(
          'Diese Kampagne wurde schon versandt und lässt sich nicht mehr ändern. Bitte duplizieren.'
        );
      }

      if (current.sendStatus && IN_FLIGHT.includes(current.sendStatus)) {
        throw new BadRequestException(
          'Während des Versands lässt sich die Kampagne nicht ändern.'
        );
      }

      if (changesChannel) {
        throw new BadRequestException(
          'Der Versandweg lässt sich nicht mehr ändern, sobald die Kampagne geplant oder zu Mailchimp übertragen ist. Bitte duplizieren.'
        );
      }

      throw new BadRequestException(
        'Die Kampagne wurde eben geändert. Bitte neu laden.'
      );
    }

    return this.get(id);
  }

  archive(id: string) {
    return this.setStatus(id, NewsletterCampaignStatus.archived);
  }

  unarchive(id: string) {
    return this.setStatus(id, NewsletterCampaignStatus.active);
  }

  /**
   * Archiving is not an edit of the issue: `modifiedAt` is written back as it
   * was, or `@updatedAt` would move every archived or restored issue to the
   * top of the list. A campaign that would still go out is not archived, in
   * the same conditional write.
   */
  private async setStatus(id: string, status: NewsletterCampaignStatus) {
    const existing = await this.row(id);

    const { count } = await this.prisma.newsletterCampaign.updateMany({
      where: {
        id,
        ...(status === NewsletterCampaignStatus.archived ?
          statusNotIn(NOT_ARCHIVABLE)
        : {}),
      },
      data: { status, modifiedAt: existing.modifiedAt },
    });

    if (!count) {
      throw new BadRequestException(
        'Eine geplante oder laufende Kampagne lässt sich nicht archivieren. Bitte zuerst abbrechen.'
      );
    }

    return this.get(id);
  }

  /**
   * Preview and report share one render: the report has to measure the very
   * HTML the preview shows. Unresolved articles are rendered as a visible note
   * rather than failing — a preview exists to show what is wrong.
   */
  async preview(id: string) {
    const { html } = await this.renderer.render(
      parseDocument((await this.row(id)).document)
    );

    return html;
  }

  /** The preview with one reader's values in the merge fields. */
  async previewAs(id: string, userId: string) {
    return this.merge.preview(await this.preview(id), userId);
  }

  async report(id: string) {
    const { html, missing } = await this.renderer.render(
      parseDocument((await this.row(id)).document)
    );

    return this.fullReport(html, missing);
  }

  private async fullReport(html: string, missing: string[]) {
    return {
      ...newsletterReport(html, missing),
      smtpProblems: await this.merge.smtpProblems(html),
    };
  }

  /**
   * Renders the stored issue into its Mailchimp draft. Never sends or schedules
   * a campaign — sending stays a manual step in Mailchimp.
   */
  async publish(id: string) {
    const campaign = await this.row(id);

    if (campaign.channel === NewsletterCampaignChannel.smtp) {
      throw new PublishError(
        'Diese Kampagne wird über SMTP versandt, nicht über Mailchimp.'
      );
    }
    const { html, document, missing } = await this.renderer.render(
      parseDocument(campaign.document)
    );

    // Publishing is the point of no return for the text, so a teaser whose
    // article has vanished stops it. The preview renders the same issue as a
    // visible note.
    if (missing.length) {
      throw new PublishError(
        `${missing.length} Artikel konnten nicht geladen werden. Bitte im Editor prüfen.`
      );
    }

    // A `list` condition names one of our own lists, which Mailchimp knows
    // nothing about (P15): it would show the block to nobody.
    const onLists = document.blocks.filter(
      block => block.condition?.kind === 'list'
    ).length;

    if (onLists) {
      throw new PublishError(
        `Mailchimp kennt keine Bedingung auf Listen: ${
          onLists === 1 ? 'ein Block zeigt' : `${onLists} Blöcke zeigen`
        } sich nur Lesenden einer Liste. Bitte stattdessen eine Mailchimp-Gruppe wählen.`
      );
    }

    // Mailchimp refuses to *send* a campaign without an unsubscribe link and a
    // postal address, but accepts the draft happily — so an issue missing them
    // would read as published here and fail at the send, in front of a deadline.
    const missingTags = missingRequiredFooterTags(html);

    if (missingTags.length) {
      throw new PublishError(
        `In der Fusszeile fehlen von Mailchimp verlangte Merge-Tags: ${missingTags
          .map(describeRequiredTag)
          .join(', ')}.`
      );
    }

    const pushed = await this.mailchimp.pushDraft(
      campaign.mailchimpCampaignId,
      {
        title: campaign.title,
        subject: campaign.title,
        previewText: document.preheader,
      },
      html
    );

    await this.prisma.newsletterCampaign.update({
      where: { id },
      data: {
        mailchimpCampaignId: pushed.campaign.id,
        mailchimpCampaignWebId: pushed.campaign.webId,
      },
    });

    return { ...pushed, report: await this.fullReport(html, missing) };
  }
}
