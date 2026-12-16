import { Inject, Injectable, Optional } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import {
  compileMerge,
  MergeSyntaxError,
  MergeTemplate,
  renderMerge,
  validateMerge,
} from '@wepublish/newsletter/email';
import { URLAdapter } from '@wepublish/nest-modules';
import { NewsletterRenderService } from '../newsletter-render.service';
import { parseDocument } from '../parse';
import { NewsletterTokens } from '../tokens/newsletter-token';
import {
  NEWSLETTER_HOST_URL,
  NEWSLETTER_TOKENS,
} from '../tokens/newsletter-tokens.provider';
import {
  CompiledLink,
  compileCampaignHtml,
  plainTemplate,
} from './compile-campaign';
import { MergeScopeSnapshot, newsletterPages, webScope } from './merge-scope';

/**
 * The issue cannot be compiled: what the editor has to fix, one message each.
 * A retry cannot fix it, so the prepare job fails at once (§6.4).
 */
export class SnapshotError extends Error {
  constructor(readonly problems: string[]) {
    super(problems.join('\n'));
    this.name = 'SnapshotError';
  }
}

/** What the compile needs of a campaign. */
export interface SnapshotCampaign {
  id: string;
  title: string;
  document: unknown;
  listId: string | null;
  subject: string | null;
  trackOpens: boolean | null;
  trackClicks: boolean | null;
  utmCampaign: string | null;
}

export interface CampaignSnapshot {
  subject: string;
  html: string;
  text: string;
  webHtml: string;
  links: CompiledLink[];
  scope: MergeScopeSnapshot;
}

/** The three templates of a snapshot, compiled once per process. */
export interface CompiledTemplates {
  subject: MergeTemplate;
  html: MergeTemplate;
  text: MergeTemplate;
}

const WEB_CACHE_MS = 60_000;

const compiled = (source: string, kind: 'html' | 'plain' | 'subject') => {
  try {
    return { template: compileMerge(source, kind) };
  } catch (error) {
    if (error instanceof MergeSyntaxError) {
      return { problem: error.message };
    }

    throw error;
  }
};

/** Compiles the three templates of a stored snapshot. */
export function snapshotTemplates(snapshot: {
  subject: string;
  html: string;
  text: string;
}): CompiledTemplates {
  return {
    subject: compileMerge(snapshot.subject, 'subject'),
    html: compileMerge(snapshot.html, 'html'),
    text: compileMerge(snapshot.text, 'plain'),
  };
}

/**
 * Turns a campaign's document into what every mail of its send and its web
 * version are filled from (P7, §6.4 step 2): render, sort and store the
 * links, convert the text part from the compiled HTML, validate the merge
 * tags, and read the definitions and the sender's and list's values.
 *
 * It only reads. The prepare job stores the result under the campaign lock;
 * test mails and the web version before the first prepare use it as it is.
 */
@Injectable()
export class NewsletterSnapshotService {
  private webCache = new Map<string, { html: string | null; until: number }>();

  constructor(
    private prisma: PrismaClient,
    private renderer: NewsletterRenderService,
    private urls: URLAdapter,
    @Inject(NEWSLETTER_HOST_URL) private hostUrl: string,
    @Optional()
    @Inject(NEWSLETTER_TOKENS)
    private tokens: NewsletterTokens | null = null
  ) {}

  /** The merge scope a send over SMTP reads once, at its compile (§6.2). */
  async scope(listId: string | null): Promise<MergeScopeSnapshot> {
    if (!listId) {
      throw new SnapshotError(['Die Kampagne hat keine Liste']);
    }

    const [definitions, sender, list, lists] = await Promise.all([
      this.prisma.newsletterMergeField.findMany({
        orderBy: { position: 'asc' },
        select: { tag: true, expression: true, fallback: true },
      }),
      this.prisma.settingNewsletterSender.findFirst({
        orderBy: { createdAt: 'asc' },
      }),
      this.prisma.newsletterList.findUnique({
        where: { id: listId },
        select: { id: true, name: true, slug: true, description: true },
      }),
      this.prisma.newsletterList.findMany({
        orderBy: { createdAt: 'asc' },
        select: {
          id: true,
          mailchimpInterestCategory: true,
          mailchimpInterestName: true,
        },
      }),
    ]);

    if (!sender) {
      throw new SnapshotError([
        'Es ist kein Absender für Newsletter eingerichtet',
      ]);
    }

    if (!list) {
      throw new SnapshotError(['Die Liste der Kampagne gibt es nicht mehr']);
    }

    return {
      definitions,
      sender: {
        fromName: sender.fromName,
        fromAddress: sender.fromAddress,
        replyToAddress: sender.replyToAddress,
        organisationName: sender.organisationName,
        postalAddress: sender.postalAddress,
        phone: sender.phone,
      },
      list,
      lists: lists.map(list => ({
        id: list.id,
        interest:
          list.mailchimpInterestCategory && list.mailchimpInterestName ?
            {
              category: list.mailchimpInterestCategory,
              group: list.mailchimpInterestName,
            }
          : null,
      })),
      websiteUrl: this.urls.getWebsiteUrl().replace(/\/+$/, ''),
      trackingBaseUrl: (sender.trackingBaseUrl || this.hostUrl).replace(
        /\/+$/,
        ''
      ),
    };
  }

  /** The web version's own link (`ARCHIVE`), or empty without a key. */
  archiveUrl(campaignId: string, websiteUrl: string) {
    return this.tokens ?
        newsletterPages(websiteUrl).issue(
          this.tokens.sign({ kind: 'web', id: campaignId })
        )
      : '';
  }

  async compile(
    campaign: SnapshotCampaign,
    now = new Date()
  ): Promise<CampaignSnapshot> {
    const scope = await this.scope(campaign.listId);
    const rendered = await this.renderer.render(
      parseDocument(campaign.document)
    );

    if (rendered.missing.length) {
      throw new SnapshotError([
        `${rendered.missing.length} Artikel konnten nicht geladen werden. Bitte im Editor prüfen.`,
      ]);
    }

    const issue = compileCampaignHtml(rendered.html, {
      websiteUrl: scope.websiteUrl,
      utmCampaign: campaign.utmCampaign,
      trackOpens: campaign.trackOpens ?? false,
      trackClicks: campaign.trackClicks ?? false,
    });
    // After the link rewriting, so the text part's links are tracked too.
    const text = plainTemplate(issue.html);
    const subject = campaign.subject?.trim() || campaign.title;

    const html = compiled(issue.html, 'html');
    const plain = compiled(text, 'plain');
    const subjectTemplate = compiled(subject, 'subject');
    const problems = [
      ...issue.problems,
      ...[html, plain, subjectTemplate].flatMap(({ problem }) =>
        problem ? [problem] : []
      ),
    ];

    if (html.template && plain.template && subjectTemplate.template) {
      problems.push(
        ...validateMerge({
          html: html.template,
          text: plain.template,
          subject: subjectTemplate.template,
          fields: scope.definitions.map(({ tag }) => tag),
          lists: scope.lists,
          sender: { phone: !!scope.sender.phone },
          list: { description: !!scope.list.description },
          internal: true,
        })
      );
    }

    if (problems.length || !html.template) {
      throw new SnapshotError([...new Set(problems)]);
    }

    const webHtml = renderMerge(
      html.template,
      webScope(scope, {
        archiveUrl: this.archiveUrl(campaign.id, scope.websiteUrl),
        now,
        links: new Map(issue.links.map(link => [link.position, link.url])),
      })
    );

    return {
      subject,
      html: issue.html,
      text,
      webHtml,
      links: issue.links,
      scope,
    };
  }

  /**
   * The issue page's content (P5): the stored web version once the campaign
   * is compiled, so the page shows what went out; before that the current
   * document, cached for a minute. Null when there is nothing to show.
   */
  async webVersion(campaignId: string): Promise<string | null> {
    const campaign = await this.prisma.newsletterCampaign.findUnique({
      where: { id: campaignId },
      select: {
        id: true,
        title: true,
        document: true,
        listId: true,
        subject: true,
        trackOpens: true,
        trackClicks: true,
        utmCampaign: true,
        compiledAt: true,
        webHtml: true,
      },
    });

    if (!campaign) {
      return null;
    }

    if (campaign.compiledAt) {
      return campaign.webHtml;
    }

    const cached = this.webCache.get(campaignId);

    if (cached && cached.until > Date.now()) {
      return cached.html;
    }

    let html: string | null = null;

    try {
      html = (await this.compile(campaign)).webHtml;
    } catch (error) {
      if (!(error instanceof SnapshotError)) {
        throw error;
      }
    }

    this.webCache.set(campaignId, { html, until: Date.now() + WEB_CACHE_MS });

    return html;
  }
}
