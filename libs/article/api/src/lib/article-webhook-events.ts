import { Injectable } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { MediaAdapter } from '@wepublish/image/api';
import { URLAdapter } from '@wepublish/nest-modules';
import {
  Webhook,
  WebhookContext,
  WebhookEventData,
} from '@wepublish/webhook/api';

export type PublicArticleState = Pick<
  WebhookEventData<'article.unpublished'>,
  'articleId' | 'url' | 'title'
>;

const trimmed = (text: string | null | undefined) => text?.trim() || null;

/**
 * Reads what the article's webhooks report. The decorators below reach it
 * through the service they sit on (`webhooks`); it needs the URL and media
 * adapters, which a hook has no other way to get.
 */
@Injectable()
export class ArticleWebhookEvents {
  constructor(
    private prisma: PrismaClient,
    private urls: URLAdapter,
    private media: MediaAdapter
  ) {}

  /**
   * What readers see of the article right now, or null when it is not
   * public. Read before the write: afterwards the URL and title are gone.
   */
  async publicState(articleId: string): Promise<PublicArticleState | null> {
    const article = await this.prisma.article.findUnique({
      where: { id: articleId },
      include: {
        ArticleRevisionPublished: { include: { articleRevision: true } },
      },
    });
    const revision = article?.ArticleRevisionPublished?.articleRevision;

    if (!article?.publishedAt || article.publishedAt > new Date() || !revision) {
      return null;
    }

    return {
      articleId,
      url: await this.urls.getArticleUrl(article),
      title: trimmed(revision.title),
    };
  }

  /**
   * The public snapshot of the publication that was just made: the newest
   * revision with a publication time, also when that time is still ahead.
   */
  async snapshot(
    articleId: string
  ): Promise<WebhookEventData<'article.published'> | null> {
    const article = await this.prisma.article.findUnique({
      where: { id: articleId },
      include: {
        tags: { include: { tag: true } },
        revisions: {
          where: { publishedAt: { not: null } },
          orderBy: { createdAt: 'desc' },
          take: 1,
          include: {
            image: true,
            authors: {
              include: { author: true },
              orderBy: { position: 'asc' },
            },
          },
        },
      },
    });
    const revision = article?.revisions[0];

    if (!article || !revision?.publishedAt) {
      return null;
    }

    return {
      articleId,
      url: await this.urls.getArticleUrl(article),
      title: trimmed(revision.title),
      preTitle: trimmed(revision.preTitle),
      lead: trimmed(revision.lead),
      authors:
        revision.hideAuthor ?
          []
        : revision.authors.map(({ author }) => ({
            id: author.id,
            name: author.name,
          })),
      tags: article.tags.flatMap(({ tag }) =>
        tag.tag ? [{ id: tag.id, tag: tag.tag }] : []
      ),
      imageUrl:
        revision.image ? await this.media.getImageURL(revision.image) : null,
      publishedAt: revision.publishedAt.toISOString(),
    };
  }
}

/** A method whose first argument is the article's id. */
type ById = [id: string, ...rest: any[]]; // eslint-disable-line @typescript-eslint/no-explicit-any

const facts = (self: unknown) =>
  (self as { webhooks: ArticleWebhookEvents }).webhooks;
const publicStateBefore = ({ self, args: [id] }: WebhookContext<ById>) =>
  facts(self).publicState(id);

/**
 * `article.published`, for the method that publishes an article. Fires when
 * an article that was not public is published, now or for a later time; a
 * new version of a public article is not a publication.
 */
export const ArticlePublishedWebhook = () =>
  Webhook('article.published', {
    before: publicStateBefore,
    after: ({
      self,
      args: [id],
      before,
    }: WebhookContext<ById, unknown, PublicArticleState | null>) =>
      before ? null : facts(self).snapshot(id),
  });

/**
 * `article.unpublished`, for a method that takes an article offline. Fires
 * when the article was public before the method ran.
 */
export const ArticleUnpublishedWebhook = (
  reason: WebhookEventData<'article.unpublished'>['reason']
) =>
  Webhook('article.unpublished', {
    before: publicStateBefore,
    after: ({
      before,
    }: WebhookContext<ById, unknown, PublicArticleState | null>) =>
      before && { ...before, reason, unpublishedAt: new Date().toISOString() },
  });
