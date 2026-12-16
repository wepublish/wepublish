import { Inject, Optional } from '@nestjs/common';
import {
  Args,
  Field,
  Mutation,
  ObjectType,
  Query,
  Resolver,
} from '@nestjs/graphql';
import { Public } from '@wepublish/authentication/api';
import { NewsletterSnapshotService } from '../send/newsletter-snapshot.service';
import { NewsletterTokens } from '../tokens/newsletter-token';
import { NEWSLETTER_TOKENS } from '../tokens/newsletter-tokens.provider';
import { NewsletterUnsubscribeService } from './newsletter-unsubscribe.service';

@ObjectType()
export class NewsletterUnsubscribeInfo {
  @Field()
  listName!: string;
}

/**
 * What the website's newsletter pages read (P5). Not behind a feature: the
 * links in mails already sent must keep working when the channel is off.
 * None of it is in the anonymous answer cache, which only takes listed
 * queries (gotchas-api).
 */
@Resolver()
export class NewsletterPublicResolver {
  constructor(
    private unsubscribe: NewsletterUnsubscribeService,
    private snapshots: NewsletterSnapshotService,
    @Optional()
    @Inject(NEWSLETTER_TOKENS)
    private tokens: NewsletterTokens | null = null
  ) {}

  @Public()
  @Query(() => NewsletterUnsubscribeInfo, {
    nullable: true,
    description: `The list an unsubscribe link of a newsletter mail leaves, or null for a broken link. Changes nothing.`,
  })
  newsletterUnsubscribeInfo(@Args('token') token: string) {
    return this.unsubscribe.info(token);
  }

  @Public()
  @Mutation(() => NewsletterUnsubscribeInfo, {
    nullable: true,
    description: `Takes the reader of a newsletter mail off its list, or answers null for a broken link. Idempotent.`,
  })
  unsubscribeNewsletter(@Args('token') token: string) {
    return this.unsubscribe.unsubscribe(token);
  }

  @Public()
  @Query(() => String, {
    nullable: true,
    description: `The web version of a newsletter issue as one HTML document, without personal data or tracking; null for a broken link.`,
  })
  async newsletterWebVersion(@Args('token') token: string) {
    const payload = this.tokens?.verify(token);

    return payload?.kind === 'web' ?
        this.snapshots.webVersion(payload.id)
      : null;
  }
}
