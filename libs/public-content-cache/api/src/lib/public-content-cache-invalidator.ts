import { Injectable, OnModuleDestroy } from '@nestjs/common';
import {
  CatchUpScheduler,
  NamespaceResets,
  REPLICAS_CAUGHT_UP_MS,
} from '@wepublish/kv-ttl-cache/api';
import { PublicationTimers } from '@wepublish/utils/api';
import {
  WebsiteLayoutSignal,
  WebsitePathsSignal,
} from '@wepublish/website-revalidation/api';
import {
  type ArticlePage,
  NAVIGATIONS_NAMESPACE,
  type PublicContent,
  PUBLIC_COMMENTS_NAMESPACE,
  PUBLIC_CONTENT_NAMESPACE,
  articlePagePaths,
  contentCacheNamespace,
} from './public-content-namespaces';

const LONGEST_SCHEDULE_MS = 24 * 60 * 60 * 1000;
const RESET_GAP_MS = 2000;
const LONGEST_HOLD_MS = 5000;

type HeldResets = {
  lastAt: number;
  plan: number;
  due: { at: number; by: number; silent: boolean }[];
};

@Injectable()
export class PublicContentCacheInvalidator implements OnModuleDestroy {
  private timers = new Map<string, PublicationTimers>();
  private held = new Map<string, HeldResets>();

  constructor(
    private readonly resets: NamespaceResets,
    private readonly paths: WebsitePathsSignal,
    private readonly layout: WebsiteLayoutSignal,
    private readonly catchUp: CatchUpScheduler
  ) {}

  async onModuleDestroy() {
    for (const timers of this.timers.values()) {
      timers.clear();
    }

    await Promise.allSettled(
      [...this.held]
        .filter(([, held]) => held.due.length)
        .map(([namespace, held]) =>
          this.resetDue(
            namespace,
            held,
            Math.max(...held.due.map(({ at }) => at))
          )
        )
    );
  }

  invalidateAt(at: Date | null | undefined, ...contents: PublicContent[]) {
    const wait = (at?.getTime() ?? Number.NaN) - Date.now();

    if (!at || !(wait > 0) || wait > LONGEST_SCHEDULE_MS) {
      return;
    }

    const key = [...contents].sort().join(',');
    const timers = this.timers.get(key) ?? new PublicationTimers();
    this.timers.set(key, timers);
    timers.schedule([at], () => this.invalidate(...contents));
  }

  invalidateNavigations() {
    return this.resets.reset(NAVIGATIONS_NAMESPACE);
  }

  async invalidate(...contents: PublicContent[]) {
    await this.invalidateDraft(...contents);
    await this.resetPublicContent();
  }

  private resetPublicContent({ silent = false }: { silent?: boolean } = {}) {
    return this.resetCoalesced(PUBLIC_CONTENT_NAMESPACE, {
      silent,
      again: REPLICAS_CAUGHT_UP_MS,
    });
  }

  private async resetCoalesced(
    namespace: string,
    { silent = false, again }: { silent?: boolean; again?: number }
  ) {
    const now = Date.now();
    const held = this.held.get(namespace) ?? {
      lastAt: -Infinity,
      plan: 0,
      due: [],
    };

    const by = now + LONGEST_HOLD_MS;

    this.held.set(namespace, held);
    held.due.push(
      { at: now, by, silent },
      ...(again ? [{ at: now + again, by, silent }] : [])
    );

    if (now - held.lastAt >= RESET_GAP_MS) {
      await this.resetDue(namespace, held, now);
    } else {
      this.planNext(namespace, held);
    }
  }

  private async resetDue(namespace: string, held: HeldResets, until: number) {
    const due = held.due.filter(({ at }) => at <= until);

    held.due = held.due.filter(({ at }) => at > until);
    held.lastAt = Math.max(Date.now(), until);
    this.planNext(namespace, held);

    await this.resets.reset(namespace, {
      silent: due.every(({ silent }) => silent),
    });
  }

  private planNext(namespace: string, held: HeldResets) {
    const plan = ++held.plan;

    if (!held.due.length) {
      return;
    }

    const at = Math.max(
      held.lastAt + RESET_GAP_MS,
      Math.min(
        Math.max(...held.due.map(({ at }) => at)),
        Math.min(...held.due.map(({ by }) => by))
      )
    );

    this.catchUp.after(Math.max(0, at - Date.now()), async () => {
      if (plan === held.plan) {
        await this.resetDue(namespace, held, at);
      }
    });
  }

  async invalidateDraft(...contents: PublicContent[]) {
    await Promise.all(
      contents.map(content => this.resets.reset(contentCacheNamespace(content)))
    );
  }

  async invalidateArticlePages(...articles: ArticlePage[]) {
    await this.paths.changed([...new Set(articles.flatMap(articlePagePaths))]);
  }

  async invalidateArticleAnswers(...articles: ArticlePage[]) {
    await this.resetPublicContent({ silent: true });
    await this.invalidateArticlePages(...articles);
  }

  invalidateArticleLayout() {
    return this.layout.changed();
  }

  async invalidateComments(removed = false, ...articles: ArticlePage[]) {
    await this.resetCoalesced(PUBLIC_COMMENTS_NAMESPACE, {});

    if (removed) {
      await this.invalidate();
    }

    if (articles.length) {
      await this.invalidateArticlePages(...articles);
    }
  }

  async invalidateReaderComments(removed = false, ...articles: ArticlePage[]) {
    await this.resetCoalesced(PUBLIC_COMMENTS_NAMESPACE, {});

    if (removed) {
      await this.resetPublicContent({ silent: true });
    }

    if (articles.length) {
      await this.invalidateArticlePages(...articles);
    }
  }
}
