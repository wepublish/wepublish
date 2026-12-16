import { Injectable } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { MediaAdapter } from '@wepublish/image/api';
import { URLAdapter } from '@wepublish/nest-modules';
import {
  Webhook,
  WebhookContext,
  WebhookEventData,
} from '@wepublish/webhook/api';

export type PublicPageState = Pick<
  WebhookEventData<'page.unpublished'>,
  'pageId' | 'url' | 'title'
>;

const trimmed = (text: string | null | undefined) => text?.trim() || null;

/**
 * Reads what the page's webhooks report. The decorators below reach it
 * through the service they sit on (`webhooks`); it needs the URL and media
 * adapters, which a hook has no other way to get.
 */
@Injectable()
export class PageWebhookEvents {
  constructor(
    private prisma: PrismaClient,
    private urls: URLAdapter,
    private media: MediaAdapter
  ) {}

  /**
   * What readers see of the page right now, or null when it is not
   * public. Read before the write: afterwards the URL and title are gone.
   */
  async publicState(pageId: string): Promise<PublicPageState | null> {
    const page = await this.prisma.page.findUnique({
      where: { id: pageId },
      include: {
        PagesRevisionPublished: { include: { pageRevision: true } },
      },
    });
    const revision = page?.PagesRevisionPublished?.pageRevision;

    if (!page?.publishedAt || page.publishedAt > new Date() || !revision) {
      return null;
    }

    return {
      pageId,
      url: await this.urls.getPageUrl(page),
      title: trimmed(revision.title),
    };
  }

  /**
   * The public snapshot of the publication that was just made: the newest
   * revision with a publication time, also when that time is still ahead.
   */
  async snapshot(
    pageId: string
  ): Promise<WebhookEventData<'page.published'> | null> {
    const page = await this.prisma.page.findUnique({
      where: { id: pageId },
      include: {
        tags: { include: { tag: true } },
        revisions: {
          where: { publishedAt: { not: null } },
          orderBy: { createdAt: 'desc' },
          take: 1,
          include: { image: true },
        },
      },
    });
    const revision = page?.revisions[0];

    if (!page || !revision?.publishedAt) {
      return null;
    }

    return {
      pageId,
      url: await this.urls.getPageUrl(page),
      title: trimmed(revision.title),
      description: trimmed(revision.description),
      tags: page.tags.flatMap(({ tag }) =>
        tag.tag ? [{ id: tag.id, tag: tag.tag }] : []
      ),
      imageUrl:
        revision.image ? await this.media.getImageURL(revision.image) : null,
      publishedAt: revision.publishedAt.toISOString(),
    };
  }
}

/** A method whose first argument is the page's id. */
type ById = [id: string, ...rest: any[]]; // eslint-disable-line @typescript-eslint/no-explicit-any

const facts = (self: unknown) =>
  (self as { webhooks: PageWebhookEvents }).webhooks;
const publicStateBefore = ({ self, args: [id] }: WebhookContext<ById>) =>
  facts(self).publicState(id);

/**
 * `page.published`, for the method that publishes a page. Fires when
 * a page that was not public is published, now or for a later time; a
 * new version of a public page is not a publication.
 */
export const PagePublishedWebhook = () =>
  Webhook('page.published', {
    before: publicStateBefore,
    after: ({
      self,
      args: [id],
      before,
    }: WebhookContext<ById, unknown, PublicPageState | null>) =>
      before ? null : facts(self).snapshot(id),
  });

/**
 * `page.unpublished`, for a method that takes a page offline. Fires
 * when the page was public before the method ran.
 */
export const PageUnpublishedWebhook = (
  reason: WebhookEventData<'page.unpublished'>['reason']
) =>
  Webhook('page.unpublished', {
    before: publicStateBefore,
    after: ({
      before,
    }: WebhookContext<ById, unknown, PublicPageState | null>) =>
      before && { ...before, reason, unpublishedAt: new Date().toISOString() },
  });
