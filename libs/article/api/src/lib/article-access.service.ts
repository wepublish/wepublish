import { Injectable, Scope, NotFoundException } from '@nestjs/common';
import { Article } from '@prisma/client';
import { AuthSession } from '@wepublish/authentication/api';
import {
  EngagementRuleService,
  MeterService,
  NewsletterSignupService,
  ReaderContextService,
  ReaderRequest,
  articleTarget,
  matchingRules,
  maxMeterWindowDays,
  meteredAccess,
  recordRead,
  resolvePrompts,
  toEngagementPrompt,
} from '@wepublish/engagement/api';
import {
  PaywallDataloaderService,
  PaywallMemberPlansDataloader,
  PaywallService,
} from '@wepublish/paywall/api';
import { SettingName, SettingsService } from '@wepublish/settings/api';
import { ArticleDataloaderService } from './article-dataloader.service';
import {
  AccessPaywall,
  ArticleAccessResult,
  evaluateArticleAccess,
  isRestricted,
} from './article-access';

/**
 * `viewArticle` leaves its decision on the request, so the `blocks` of the
 * article it returns are cut (or not) the same way.
 */
export type ArticleRequest = ReaderRequest & {
  engagementAccess?: Map<string, ArticleAccessResult>;
};

/**
 * Decides whether a reader gets every block of an article, once per article
 * and request. The decisions belong to one reader: request scoped, explicitly.
 */
@Injectable({ scope: Scope.REQUEST })
export class ArticleAccessService {
  private decisions = new Map<string, Promise<ArticleAccessResult>>();

  constructor(
    private articles: ArticleDataloaderService,
    private paywalls: PaywallDataloaderService,
    private paywallMemberPlans: PaywallMemberPlansDataloader,
    private paywallService: PaywallService,
    private readers: ReaderContextService,
    private rules: EngagementRuleService,
    private meters: MeterService,
    private signups: NewsletterSignupService,
    private settings: SettingsService
  ) {}

  /**
   * How many blocks RSS, Atom and JSON feeds publish, all when undefined.
   * Anyone can ask for feed blocks, so never more than the feedPaywalledContent
   * setting puts into the public feeds. Metered rules never cut feeds.
   */
  async feedBlockLimit(articleId: string): Promise<number | undefined> {
    const article = await this.articles.load(articleId);
    const paywall =
      article?.paywallId ? await this.paywalls.load(article.paywallId) : null;

    if (!paywall?.active) {
      return undefined;
    }

    const setting = await this.settings
      .settingByName(SettingName.FEED_PAYWALLED_CONTENT)
      .catch(() => null);

    switch (setting?.value) {
      case 'full':
        return undefined;
      case 'visible':
        return paywall.hideContentAfter;
      default:
        return 0;
    }
  }

  /**
   * Access for `ArticleRevision.blocks` without `viewArticle`: server
   * rendering and API consumers. It reads a logged-in reader's meter but never
   * records a read; only `viewArticle` does.
   */
  accessFor(
    req: ArticleRequest,
    session: AuthSession | null | undefined,
    articleId: string
  ): Promise<ArticleAccessResult> {
    if (!articleId) {
      return Promise.resolve({ granted: true });
    }

    const viewed = req.engagementAccess?.get(articleId);

    if (viewed) {
      return Promise.resolve(viewed);
    }

    const known = this.decisions.get(articleId);

    if (known) {
      return known;
    }

    const decision = this.decide(req, session, articleId);
    this.decisions.set(articleId, decision);

    return decision;
  }

  async view({
    req,
    session,
    articleId,
    meterToken,
    paywallBypassToken,
    newsletterToken,
    utm,
  }: {
    req: ArticleRequest;
    session: AuthSession | null | undefined;
    articleId: string;
    meterToken?: string | null;
    paywallBypassToken?: string | null;
    newsletterToken?: string | null;
    utm?: string[] | null;
  }) {
    const article = await this.articles.load(articleId);

    if (!article) {
      throw new NotFoundException(
        `Article with id ${articleId} was not found.`
      );
    }

    const now = new Date();
    const [requestReader, paywall, rules, paywallBypassed] = await Promise.all([
      this.readers.forRequest(req, session),
      this.paywallOf(article, paywallBypassToken),
      this.rules.getActiveRules(),
      this.readers.isPaywallBypassToken(paywallBypassToken),
    ]);
    const reader = {
      ...requestReader,
      utm: utm ?? undefined,
      newsletter:
        this.signups.statusOf(newsletterToken) ?? requestReader.newsletter,
    };
    const matching = matchingRules(
      rules,
      { ...reader, paywallBypassed },
      articleTarget({ ...article, hasActivePaywall: !!paywall?.active })
    );
    const meter = await this.meters.load(reader, meterToken);
    const metered = meteredAccess({
      rules: matching,
      meter,
      articleId,
      now,
    });
    const access = evaluateArticleAccess({
      reader,
      paywall,
      metered,
      bypassToken: paywallBypassToken,
    });
    const maxWindowDays = maxMeterWindowDays(rules);
    const read =
      access.granted && metered.granted && metered.record ?
        recordRead(meter, articleId, now, { maxWindowDays })
      : meter;

    req.engagementAccess ??= new Map();
    req.engagementAccess.set(articleId, access);

    return {
      article,
      access,
      // Logged-in meters are kept on the server, only written when they grew.
      meterToken:
        reader.privileged || (reader.userId && read === meter) ?
          null
        : await this.meters.save(reader, read, maxWindowDays),
      prompts: resolvePrompts({
        rules: matching,
        meter,
        articleId,
        now,
        restriction:
          isRestricted(access) && access.ruleId && access.stageId ?
            { ruleId: access.ruleId, stageId: access.stageId }
          : undefined,
      }).map(toEngagementPrompt),
    };
  }

  private async decide(
    req: ArticleRequest,
    session: AuthSession | null | undefined,
    articleId: string
  ): Promise<ArticleAccessResult> {
    const article = await this.articles.load(articleId);

    if (!article) {
      return { granted: true };
    }

    const reader = await this.readers.forRequest(req, session);

    if (reader.privileged) {
      return { granted: true };
    }

    const [paywall, rules, meter] = await Promise.all([
      this.paywallOf(article),
      this.rules.getActiveRules(),
      // Logged-in readers' meter lives on the server; anonymous requests
      // count as having read nothing.
      this.meters.load(reader, null),
    ]);

    return evaluateArticleAccess({
      reader,
      paywall,
      metered: meteredAccess({
        rules: matchingRules(
          rules,
          reader,
          articleTarget({ ...article, hasActivePaywall: !!paywall?.active })
        ),
        meter,
        articleId,
        now: new Date(),
      }),
    });
  }

  private async paywallOf(
    article: Pick<Article, 'paywallId'>,
    bypassToken?: string | null
  ): Promise<AccessPaywall | null> {
    const paywall =
      article.paywallId ? await this.paywalls.load(article.paywallId) : null;

    if (!paywall) {
      return null;
    }

    const needsMembers = paywall.active && paywall.enforced;
    const [memberPlans, bypasses] = await Promise.all([
      needsMembers ? this.paywallMemberPlans.load(paywall.id) : [],
      needsMembers && bypassToken ?
        this.paywallService.getPaywallBypasses(paywall.id)
      : [],
    ]);

    return {
      id: paywall.id,
      active: paywall.active,
      enforced: paywall.enforced,
      anyMemberPlan: paywall.anyMemberPlan,
      hideContentAfter: paywall.hideContentAfter,
      memberPlanIds: (memberPlans ?? []).map(({ id }) => id),
      bypassTokens: bypasses.map(({ token }) => token),
    };
  }
}
