import { Inject, Injectable, Optional } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { URLAdapter } from '@wepublish/nest-modules';
import {
  HONEYPOT_POSITION,
  NewsletterTokens,
} from '../tokens/newsletter-token';
import { NEWSLETTER_TOKENS } from '../tokens/newsletter-tokens.provider';

const isWebUrl = (url: string) => {
  try {
    const { protocol } = new URL(url);
    return protocol === 'http:' || protocol === 'https:';
  } catch {
    return false;
  }
};

/**
 * The pixel and the click redirect (§6.5, §6.7). The redirect only goes to
 * URLs stored in `newsletter_links`, so it is never an open redirect, and
 * anything it cannot resolve goes to the medium's website rather than a 404:
 * often a link a mail client cut short.
 */
@Injectable()
export class NewsletterHitService {
  constructor(
    private prisma: PrismaClient,
    private urls: URLAdapter,
    @Optional()
    @Inject(NEWSLETTER_TOKENS)
    private tokens: NewsletterTokens | null = null
  ) {}

  private website() {
    return this.urls.getWebsiteUrl().replace(/\/+$/, '');
  }

  async clickTarget(token: string): Promise<string> {
    const payload = this.tokens?.verify(token);

    if (
      !payload ||
      payload.kind !== 'click' ||
      payload.link === HONEYPOT_POSITION
    ) {
      return this.website();
    }

    const link = await this.prisma.newsletterLink.findFirst({
      where: {
        position: payload.link,
        campaign: { deliveries: { some: { id: payload.id } } },
      },
      select: { url: true },
    });

    return link && isWebUrl(link.url) ? link.url : this.website();
  }
}
