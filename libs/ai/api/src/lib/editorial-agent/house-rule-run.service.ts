import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  EditorialHouseRuleRun,
  EditorialHouseRuleRunStatus,
  PrismaClient,
} from '@prisma/client';
import { describeError } from '@wepublish/utils/api';

import {
  type AiChatRequest,
  CHAT_REQUEST_TIMEOUT_MS,
} from '../chat/ai-chat.model';
import { AiChatAnswer, AiChatService } from '../chat/ai-chat.service';
import { type ArticleTraits, selectArticles } from './article-selection';
import { toReviewBlocks } from './article-text';
import { createOnce, lostTheRace } from './create-once';
import {
  EditorialAgentActor,
  EditorialAgentService,
} from './editorial-agent.service';
import {
  ARTICLES_PER_BATCH,
  buildMergeRequest,
  buildObservationRequest,
  estimateHouseRuleRun,
  type HouseRuleArticle,
  type HouseRuleCandidate,
  type HouseRuleEstimate,
  MAX_ARTICLE_LENGTH,
  MAX_CANDIDATES_PER_MERGE,
  MAX_HOUSE_RULES,
  MAX_RULES_PER_GROUP,
  mergeGroups,
  parseMergeAnswer,
  parseObservationAnswer,
} from './house-rules';

/** A request that fails is sent once more. */
export const STALE_AFTER_MS = 2 * CHAT_REQUEST_TIMEOUT_MS + 5 * 60_000;
export const RETRY_AFTER_MS = 15_000;
/** More articles would hardly show more habits, but cost as much again. */
export const MAX_ARTICLES = 200;
/** With fewer recent articles than that, older ones are read as well. */
export const ENOUGH_ARTICLES = 50;
export const INTERRUPTED =
  'Reading was interrupted, for example by a restart of the server.';

const PARALLEL_REQUESTS = 3;
const MAX_FAILURES_IN_A_ROW = 3;
const YEARS = 2;
const ESTIMATED_FROM = 20;
const MAX_ERROR_LENGTH = 1000;
// One article is an accident, not a habit.
const SEEN_IN_AT_LEAST = 2;

const { RUNNING, COMPLETED, FAILED, STOPPED } = EditorialHouseRuleRunStatus;

type RunAttempt = {
  id: string;
  attempt: number;
  providerId: string;
  prompt: string;
};

type HouseRuleSelection = {
  articleIds: string[];
  publishedCount: number;
  /** When the oldest of them was published. */
  since: Date | null;
};

// What was taken over from another medium follows the rules of that medium.
const own = { peerId: null };

const withTraits = {
  articleId: true,
  article: {
    select: { publishedAt: true, tags: { select: { tagId: true } } },
  },
  articleRevision: {
    select: {
      id: true,
      preTitle: true,
      authors: { select: { authorId: true } },
    },
  },
};

const newestFirst = [
  { article: { publishedAt: 'desc' as const } },
  { articleId: 'desc' as const },
];

const withText = {
  articleId: true,
  articleRevision: {
    select: {
      preTitle: true,
      title: true,
      lead: true,
      publishedAt: true,
      blocks: true,
    },
  },
};

type PublishedText = {
  articleId: string;
  articleRevision: {
    preTitle: string | null;
    title: string | null;
    lead: string | null;
    publishedAt: Date | null;
    blocks: unknown;
  };
};

const labelled = (label: string, text: string | null) =>
  text?.trim() ? `${label}: ${text.trim()}` : '';

const articleOf = ({
  articleId,
  articleRevision: { preTitle, title, lead, publishedAt, blocks },
}: PublishedText): HouseRuleArticle => ({
  id: articleId,
  publishedAt,
  text: [
    labelled('Dachzeile', preTitle),
    labelled('Titel', title),
    labelled('Lead', lead),
    ...toReviewBlocks(blocks).map(({ text }) => text),
  ]
    .filter(Boolean)
    .join('\n\n'),
});

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

const messageOf = (error: unknown) =>
  describeError(error).slice(0, MAX_ERROR_LENGTH);

const notInterrupted = () =>
  new BadRequestException(
    'Only reading that was interrupted can be continued.'
  );

@Injectable()
export class HouseRuleRunService {
  private logger = new Logger(HouseRuleRunService.name);
  private underWay = new Map<string, Promise<void>>();

  constructor(
    private prisma: PrismaClient,
    private agents: EditorialAgentService,
    private chat: AiChatService
  ) {}

  async latest(): Promise<EditorialHouseRuleRun | null> {
    await this.endInterrupted();

    return this.prisma.editorialHouseRuleRun.findFirst({
      where: {},
      orderBy: { createdAt: 'desc' },
    });
  }

  async estimate(): Promise<
    HouseRuleEstimate & Omit<HouseRuleSelection, 'articleIds'>
  > {
    const { articleIds, ...selection } = await this.select();
    const sample = await this.prisma.articleRevisionPublished.findMany({
      where: { articleId: { in: articleIds.slice(0, ESTIMATED_FROM) } },
      select: withText,
    });
    const characters = sample
      .map(article => articleOf(article).text.length)
      .reduce((sum, length) => sum + Math.min(length, MAX_ARTICLE_LENGTH), 0);

    return {
      ...selection,
      ...estimateHouseRuleRun(
        articleIds.length,
        sample.length ? characters / sample.length : 0
      ),
    };
  }

  async start(actor: EditorialAgentActor): Promise<EditorialHouseRuleRun> {
    const running = await this.running();

    if (running) {
      return running;
    }

    const agent = await this.agents.getHouseRuleAgent();
    const provider = await this.chat.resolveProvider(agent.providerId);
    const { articleIds } = await this.select();

    if (!articleIds.length) {
      throw new BadRequestException('There are no published articles to read.');
    }

    const batches = Array.from(
      { length: Math.ceil(articleIds.length / ARTICLES_PER_BATCH) },
      (_, position) => ({
        position,
        articleIds: articleIds.slice(
          position * ARTICLES_PER_BATCH,
          (position + 1) * ARTICLES_PER_BATCH
        ),
      })
    );
    // The database allows one running pass at a time.
    const { value: run, created } = await createOnce(
      () =>
        this.prisma.editorialHouseRuleRun.create({
          data: {
            agentId: agent.id,
            articleCount: articleIds.length,
            startedByUserId: actor.userId,
            startedByApiTokenId: actor.apiTokenId,
            batches: { createMany: { data: batches } },
          },
        }),
      () => this.running()
    );

    if (created) {
      this.inBackground(run, provider.id, agent.prompt);
    }

    return run;
  }

  async resume(id: string): Promise<EditorialHouseRuleRun> {
    const running = await this.running();
    const run = await this.find(id);

    if (running || (run.status !== FAILED && run.status !== STOPPED)) {
      throw notInterrupted();
    }

    const agent = await this.agents.getHouseRuleAgent();
    const provider = await this.chat.resolveProvider(agent.providerId);
    const processedArticles = await this.countRead(id);
    const resumed = await this.prisma.editorialHouseRuleRun
      .update({
        // Two people may continue it at the same moment.
        where: { id, status: run.status, attempt: run.attempt },
        data: {
          status: RUNNING,
          finishedAt: null,
          error: null,
          attempt: { increment: 1 },
          processedArticles,
          skippedArticles: 0,
        },
      })
      .catch(error => {
        throw lostTheRace(error) ? notInterrupted() : error;
      });

    this.inBackground(resumed, provider.id, agent.prompt);

    return resumed;
  }

  async stop(id: string): Promise<EditorialHouseRuleRun> {
    await this.prisma.editorialHouseRuleRun.updateMany({
      where: { id, status: RUNNING },
      data: { status: STOPPED, finishedAt: new Date() },
    });

    return this.find(id);
  }

  /** All articles of a small archive, otherwise a mix of the recent ones. */
  private async select(): Promise<HouseRuleSelection> {
    const since = new Date();
    since.setFullYear(since.getFullYear() - YEARS);

    const publishedCount = await this.prisma.articleRevisionPublished.count({
      where: { article: own },
    });
    const recent =
      publishedCount > MAX_ARTICLES ?
        await this.prisma.articleRevisionPublished.findMany({
          where: { article: { ...own, publishedAt: { gte: since } } },
          orderBy: newestFirst,
          select: withTraits,
        })
      : [];
    const candidates =
      recent.length >= ENOUGH_ARTICLES ?
        recent
      : await this.prisma.articleRevisionPublished.findMany({
          where: { article: own },
          orderBy: newestFirst,
          take: publishedCount > MAX_ARTICLES ? ENOUGH_ARTICLES : MAX_ARTICLES,
          select: withTraits,
        });
    const sizes = await this.sizesOf(
      candidates.map(({ articleRevision: { id } }) => id)
    );
    const articleIds = selectArticles(
      candidates.map(
        ({ articleId, article, articleRevision }): ArticleTraits => ({
          articleId,
          publishedAt: article.publishedAt,
          tags: article.tags.map(({ tagId }) => tagId),
          authors: articleRevision.authors.map(({ authorId }) => authorId),
          preTitle: articleRevision.preTitle,
          size: sizes.get(articleRevision.id) ?? 0,
        })
      ),
      MAX_ARTICLES
    );
    const selected = new Set(articleIds);
    const dates = candidates
      .filter(({ articleId }) => selected.has(articleId))
      .flatMap(({ article: { publishedAt } }) => publishedAt?.getTime() ?? []);

    return {
      articleIds,
      publishedCount,
      since: dates.length ? new Date(Math.min(...dates)) : null,
    };
  }

  // The stored size says enough about the length, and Postgres knows it without
  // reading a single text.
  private async sizesOf(revisionIds: string[]): Promise<Map<string, number>> {
    const rows = await this.prisma.$queryRaw<{ id: string; size: number }[]>`
      SELECT id, pg_column_size(blocks) AS size
      FROM "articles.revisions"
      WHERE id = ANY(${revisionIds})
    `;

    return new Map(rows.map(({ id, size }) => [id, size]));
  }

  private inBackground(
    { id, attempt }: EditorialHouseRuleRun,
    providerId: string,
    prompt: string
  ) {
    const run = { id, attempt, providerId, prompt };
    const before = this.underWay.get(id);
    const work = this.execute(run, before)
      .catch(error => this.fail(run, error))
      .catch(error =>
        this.logger.error(
          `House rules ${id} could not be marked as failed: ${describeError(error)}`
        )
      )
      .finally(() => {
        if (this.underWay.get(id) === work) {
          this.underWay.delete(id);
        }
      });

    this.underWay.set(id, work);
  }

  private async execute(
    run: RunAttempt,
    before: Promise<void> | undefined
  ): Promise<void> {
    if (before) {
      // What was asked before the stop is paid for, so it is not asked again.
      await before;
      await this.prisma.editorialHouseRuleRun.updateMany({
        where: { id: run.id, attempt: run.attempt },
        data: { processedArticles: await this.countRead(run.id) },
      });
    }

    const failure = await this.readBatches(run);

    if (!(await this.isCurrent(run))) {
      return;
    }

    if (failure) {
      return this.fail(run, failure);
    }

    await this.suggestRules(run);
  }

  /** Reads what has not been read; answers with the error it gave up on. */
  private async readBatches(run: RunAttempt): Promise<unknown> {
    const queue = await this.prisma.editorialHouseRuleBatch.findMany({
      where: { runId: run.id, readAt: null },
      orderBy: { position: 'asc' },
      select: { id: true, articleIds: true },
    });
    let failuresInARow = 0;
    let hasRead = false;
    let lastError: unknown;

    const readNext = async (): Promise<void> => {
      if (
        failuresInARow >= MAX_FAILURES_IN_A_ROW ||
        !(await this.isCurrent(run))
      ) {
        return;
      }

      const batch = queue.shift();

      if (!batch) {
        return;
      }

      try {
        await this.readBatch(run, batch);
        failuresInARow = 0;
        hasRead = true;
      } catch (error) {
        failuresInARow += 1;
        lastError = error;
        this.logger.warn(
          `House rules ${run.id} could not read a batch: ${describeError(error)}`
        );
        await this.prisma.editorialHouseRuleRun.updateMany({
          where: { id: run.id, attempt: run.attempt },
          data: {
            processedArticles: { increment: batch.articleIds.length },
            skippedArticles: { increment: batch.articleIds.length },
          },
        });
      }

      return readNext();
    };

    await Promise.all(Array.from({ length: PARALLEL_REQUESTS }, readNext));

    // Earlier starts may have read enough to go on with.
    const gaveUp =
      failuresInARow >= MAX_FAILURES_IN_A_ROW ||
      (!hasRead && !(await this.countRead(run.id)));

    return gaveUp ? lastError : undefined;
  }

  private async countRead(runId: string): Promise<number> {
    const read = await this.prisma.editorialHouseRuleBatch.findMany({
      where: { runId, readAt: { not: null } },
      select: { articleIds: true },
    });

    return read.flatMap(({ articleIds }) => articleIds).length;
  }

  private async readBatch(
    run: RunAttempt,
    batch: { id: string; articleIds: string[] }
  ): Promise<void> {
    const published = await this.prisma.articleRevisionPublished.findMany({
      where: { articleId: { in: batch.articleIds } },
      select: withText,
    });
    const articles = published.map(articleOf).filter(({ text }) => text);
    const answer =
      articles.length ?
        await this.ask(
          run,
          buildObservationRequest(run.prompt, articles),
          ({ text }) => parseObservationAnswer(text, articles)
        )
      : null;

    await this.prisma.$transaction(async transaction => {
      // Another server may have read it for a newer start in the meantime.
      const { count } = await transaction.editorialHouseRuleBatch.updateMany({
        where: { id: batch.id, readAt: null },
        data: { readAt: new Date(), readArticles: articles.length },
      });

      if (count) {
        await transaction.editorialHouseRuleObservation.createMany({
          data: (answer?.result ?? []).map((observation, position) => ({
            batchId: batch.id,
            position,
            ...observation,
          })),
        });
      }

      // A newer start counts for itself.
      await transaction.editorialHouseRuleRun.updateMany({
        where: { id: run.id, attempt: run.attempt },
        data: {
          processedArticles: { increment: batch.articleIds.length },
          ...(answer ? { model: answer.model } : {}),
        },
      });
    });
  }

  private async suggestRules(run: RunAttempt): Promise<void> {
    const [batches, observations, agent] = await Promise.all([
      this.prisma.editorialHouseRuleBatch.findMany({
        where: { runId: run.id, readAt: { not: null } },
        select: { readArticles: true },
      }),
      this.prisma.editorialHouseRuleObservation.findMany({
        where: { batch: { runId: run.id } },
        orderBy: [{ batch: { position: 'asc' } }, { position: 'asc' }],
      }),
      this.agents.getAgent(),
    ]);
    const readArticles = batches.reduce(
      (sum, batch) => sum + batch.readArticles,
      0
    );
    const rules = await this.merge(
      run,
      observations.map(({ text, example, articleIds }) => ({
        text,
        examples: example ? [example] : [],
        articleIds,
      })),
      agent.rules.filter(({ proposed }) => !proposed).map(({ text }) => text)
    );

    if (!(await this.isCurrent(run))) {
      return;
    }

    const { startedByUserId, startedByApiTokenId } = await this.find(run.id);

    await this.prisma.$transaction([
      this.prisma.editorialAgentRule.deleteMany({
        where: { agentId: agent.id, proposed: true },
      }),
      this.prisma.editorialAgentRule.createMany({
        data: rules
          .filter(({ articleIds }) => articleIds.length >= SEEN_IN_AT_LEAST)
          .map(({ text, examples, articleIds }) => ({
            agentId: agent.id,
            text,
            active: false,
            proposed: true,
            seenInArticles: articleIds.length,
            readArticles,
            examples,
            createdByUserId: startedByUserId,
            createdByApiTokenId: startedByApiTokenId,
          })),
      }),
      this.prisma.editorialHouseRuleRun.updateMany({
        where: { id: run.id, attempt: run.attempt, status: RUNNING },
        data: { status: COMPLETED, finishedAt: new Date(), error: null },
      }),
    ]);
  }

  private async merge(
    run: RunAttempt,
    candidates: HouseRuleCandidate[],
    knownRules: readonly string[]
  ): Promise<HouseRuleCandidate[]> {
    if (!candidates.length) {
      return [];
    }

    if (candidates.length > MAX_CANDIDATES_PER_MERGE) {
      const merged: HouseRuleCandidate[] = [];

      for (const group of mergeGroups(candidates)) {
        if (!(await this.isCurrent(run))) {
          return [];
        }

        merged.push(
          ...(await this.mergeOnce(run, group, knownRules, MAX_RULES_PER_GROUP))
        );
        await this.keepAlive(run);
      }

      return this.merge(run, merged, knownRules);
    }

    return this.mergeOnce(run, candidates, knownRules, MAX_HOUSE_RULES);
  }

  private async mergeOnce(
    run: RunAttempt,
    candidates: HouseRuleCandidate[],
    knownRules: readonly string[],
    limit: number
  ): Promise<HouseRuleCandidate[]> {
    const { result } = await this.ask(
      run,
      buildMergeRequest(run.prompt, candidates, knownRules, limit),
      ({ text }) => parseMergeAnswer(text, candidates, limit)
    );

    return result;
  }

  /** A long pass runs into rate limits sooner or later, so it asks twice. */
  private async ask<T>(
    run: RunAttempt,
    request: AiChatRequest,
    parse: (answer: AiChatAnswer) => T
  ): Promise<{ result: T; model: string }> {
    const attempt = async () => {
      const answer = await this.chat.complete(run.providerId, request);

      return { result: parse(answer), model: answer.model };
    };

    try {
      return await attempt();
    } catch (error) {
      await wait(RETRY_AFTER_MS);

      if (!(await this.isCurrent(run))) {
        throw error;
      }

      return attempt();
    }
  }

  private async isCurrent({ id, attempt }: RunAttempt): Promise<boolean> {
    const run = await this.prisma.editorialHouseRuleRun.findUnique({
      where: { id },
    });

    return run?.status === RUNNING && run.attempt === attempt;
  }

  private keepAlive({ id, attempt }: RunAttempt) {
    return this.prisma.editorialHouseRuleRun.updateMany({
      where: { id, attempt },
      data: { modifiedAt: new Date() },
    });
  }

  private async fail(
    { id, attempt }: RunAttempt,
    error: unknown
  ): Promise<void> {
    this.logger.warn(`House rules ${id} failed: ${describeError(error)}`);

    await this.prisma.editorialHouseRuleRun.updateMany({
      where: { id, attempt, status: RUNNING },
      data: {
        status: FAILED,
        finishedAt: new Date(),
        error: messageOf(error),
      },
    });
  }

  private async running(): Promise<EditorialHouseRuleRun | null> {
    await this.endInterrupted();

    return this.prisma.editorialHouseRuleRun.findFirst({
      where: { status: RUNNING },
    });
  }

  private async find(id: string): Promise<EditorialHouseRuleRun> {
    const run = await this.prisma.editorialHouseRuleRun.findUnique({
      where: { id },
    });

    if (!run) {
      throw new NotFoundException(`House rule run with id ${id} not found`);
    }

    return run;
  }

  private endInterrupted() {
    const now = new Date();

    return this.prisma.editorialHouseRuleRun.updateMany({
      where: {
        status: RUNNING,
        modifiedAt: { lt: new Date(now.getTime() - STALE_AFTER_MS) },
      },
      data: { status: FAILED, finishedAt: now, error: INTERRUPTED },
    });
  }
}
