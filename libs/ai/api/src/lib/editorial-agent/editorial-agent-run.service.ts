import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  EditorialAgentFinding,
  EditorialAgentRun,
  EditorialAgentRunStatus,
  EditorialSubAgent,
  EditorialSubAgentRun,
  PrismaClient,
} from '@prisma/client';
import { describeError } from '@wepublish/utils/api';

import { CHAT_REQUEST_TIMEOUT_MS } from '../chat/ai-chat.model';
import { AiChatService } from '../chat/ai-chat.service';
import { renderReviewText, toReviewBlocks } from './article-text';
import { changedQuotes, newTextShare, placeBlocks } from './block-placement';
import {
  buildChangeRequest,
  type DraftedChange,
  parseChangeAnswer,
} from './change';
import { buildClosingRequest, parseClosingAnswer } from './closing';
import { createOnce } from './create-once';
import { EditorialAgentService } from './editorial-agent.service';
import { parseSubAgentAnswer } from './findings';
import { buildSubAgentRequest } from './prompts';
import { buildRuleDraftRequest, parseRuleDraft } from './rule-draft';

export type EditorialSubAgentRunWithFindings = EditorialSubAgentRun & {
  findings: EditorialAgentFinding[];
};

export type EditorialAgentRunWithResults = EditorialAgentRun & {
  subAgentRuns: EditorialSubAgentRunWithFindings[];
};

export type RunPlacement = {
  runId: string;
  positions: (number | null)[];
  changedFindingIds: string[];
  newTextShare: number;
};

export type EditorialAgentRunActor = {
  userId: string;
  apiTokenId: string | null;
};

export type EditorialAgentRunJob = {
  articleId: string;
  providerId: string;
  agent: { prompt: string; rules: string[] };
  subAgents: Pick<EditorialSubAgent, 'id' | 'name' | 'prompt'>[];
  reviewText: string;
  blockIndexes: number[];
};

/** The assistants answer side by side, the summary comes after them. */
export const STALE_RUN_AFTER_MS = 2 * CHAT_REQUEST_TIMEOUT_MS + 5 * 60_000;
export const RUN_INTERRUPTED =
  'The review was interrupted before this assistant answered.';

export const MAX_ARTICLES_AT_ONCE = 100;
export const MAX_CHANGE_TEXT_LENGTH = 200_000;

const MAX_ERROR_LENGTH = 1000;

const withResults = {
  subAgentRuns: {
    orderBy: { position: 'asc' as const },
    include: {
      findings: {
        orderBy: [{ relevance: 'desc' as const }, { position: 'asc' as const }],
      },
    },
  },
};

const withAuthors = {
  articleRevision: {
    include: {
      authors: {
        orderBy: { position: 'asc' as const },
        include: { author: true },
      },
    },
  },
};

const activeRules = (rules: readonly { text: string; active: boolean }[]) =>
  rules.filter(({ active }) => active).map(({ text }) => text);

@Injectable()
export class EditorialAgentRunService {
  private logger = new Logger(EditorialAgentRunService.name);
  private underWay = new Map<string, AbortController>();

  constructor(
    private prisma: PrismaClient,
    private agents: EditorialAgentService,
    private chat: AiChatService
  ) {}

  async start(
    articleId: string,
    actor: EditorialAgentRunActor
  ): Promise<EditorialAgentRunWithResults> {
    await this.expireStaleRuns();

    const findRunning = () =>
      this.prisma.editorialAgentRun.findFirst({
        where: { articleId, status: EditorialAgentRunStatus.RUNNING },
        orderBy: { createdAt: 'desc' },
        include: withResults,
      });
    const running = await findRunning();

    if (running) {
      return running;
    }

    const article = await this.prisma.article.findUnique({
      where: { id: articleId },
      include: {
        ArticleRevisionDraft: { include: withAuthors },
        ArticleRevisionPending: { include: withAuthors },
        ArticleRevisionPublished: { include: withAuthors },
      },
    });

    if (!article) {
      throw new NotFoundException(`Article with id ${articleId} not found`);
    }

    const revision = (
      article.ArticleRevisionDraft ??
      article.ArticleRevisionPending ??
      article.ArticleRevisionPublished
    )?.articleRevision;
    const blocks = revision ? toReviewBlocks(revision.blocks) : [];

    if (
      !revision ||
      !(revision.title?.trim() || revision.lead?.trim() || blocks.length)
    ) {
      throw new BadRequestException('The article has no text to review.');
    }

    const agent = await this.agents.getAgent();
    const subAgents = agent.subAgents.filter(({ active }) => active);

    if (!subAgents.length) {
      throw new BadRequestException('No assistant is switched on for reviews.');
    }

    const provider = await this.chat.resolveProvider(agent.providerId);

    // The database allows one running review per article.
    const { value: run, created } = await createOnce(
      () =>
        this.prisma.editorialAgentRun.create({
          data: {
            articleId,
            articleRevisionId: revision.id,
            startedByUserId: actor.userId,
            startedByApiTokenId: actor.apiTokenId,
            subAgentRuns: {
              create: subAgents.map(({ id, name }, position) => ({
                subAgentId: id,
                name,
                position,
              })),
            },
          },
          include: withResults,
        }),
      findRunning
    );

    if (!created) {
      return run;
    }

    this.execute(run, {
      articleId,
      providerId: provider.id,
      agent: {
        prompt: agent.prompt,
        rules: activeRules(agent.rules),
      },
      subAgents,
      reviewText: renderReviewText({
        preTitle: revision.preTitle,
        title: revision.title,
        lead: revision.lead,
        authors: revision.authors.map(({ author }) => author.name),
        blocks,
      }),
      blockIndexes: blocks.map(({ index }) => index),
    }).catch(error => this.abandon(run.id, error));

    return run;
  }

  async execute(
    run: EditorialAgentRunWithResults,
    job: EditorialAgentRunJob
  ): Promise<void> {
    const controller = new AbortController();
    const { signal } = controller;

    this.underWay.set(run.id, controller);

    try {
      const succeeded = await Promise.all(
        run.subAgentRuns.map(subAgentRun =>
          this.runSubAgent(subAgentRun, job, signal)
        )
      );

      // Another instance of the API may have been told to stop it.
      if (!(await this.isRunning(run.id))) {
        return;
      }

      const completed = succeeded.some(Boolean);
      const summary =
        completed ? await this.closeReview(run.id, job, signal) : null;

      await this.prisma.editorialAgentRun.updateMany({
        where: { id: run.id, status: EditorialAgentRunStatus.RUNNING },
        data: {
          status:
            completed ?
              EditorialAgentRunStatus.COMPLETED
            : EditorialAgentRunStatus.FAILED,
          finishedAt: new Date(),
          summary,
        },
      });
    } finally {
      // When it broke off, the other assistants are still being asked.
      controller.abort();
      this.underWay.delete(run.id);
    }
  }

  /** Ends a review; what the assistants found until then stays. */
  async stop(id: string): Promise<EditorialAgentRunWithResults> {
    const data = {
      status: EditorialAgentRunStatus.STOPPED,
      finishedAt: new Date(),
    };

    // Before the requests end, so that ending them is not taken for a failure.
    await this.prisma.$transaction([
      this.prisma.editorialAgentRun.updateMany({
        where: { id, status: EditorialAgentRunStatus.RUNNING },
        data,
      }),
      this.prisma.editorialSubAgentRun.updateMany({
        where: { runId: id, status: EditorialAgentRunStatus.RUNNING },
        data,
      }),
    ]);

    this.underWay.get(id)?.abort();

    const run = await this.prisma.editorialAgentRun.findUnique({
      where: { id },
      include: withResults,
    });

    if (!run) {
      throw new NotFoundException(`Review with id ${id} not found`);
    }

    return run;
  }

  async findRun(id: string): Promise<EditorialAgentRunWithResults | null> {
    await this.expireStaleRuns();

    return this.prisma.editorialAgentRun.findUnique({
      where: { id },
      include: withResults,
    });
  }

  async latestRun(
    articleId: string
  ): Promise<EditorialAgentRunWithResults | null> {
    await this.expireStaleRuns();

    return this.prisma.editorialAgentRun.findFirst({
      where: { articleId },
      orderBy: { createdAt: 'desc' },
      include: withResults,
    });
  }

  /** For a list of articles: the latest review of each one that has any. */
  async latestRuns(
    articleIds: string[]
  ): Promise<EditorialAgentRunWithResults[]> {
    if (articleIds.length > MAX_ARTICLES_AT_ONCE) {
      throw new BadRequestException(
        `At most ${MAX_ARTICLES_AT_ONCE} articles can be asked for at once.`
      );
    }

    await this.expireStaleRuns();

    // The ids first, so that the findings of older reviews are never loaded.
    const latest = await this.prisma.editorialAgentRun.findMany({
      where: { articleId: { in: articleIds } },
      distinct: ['articleId'],
      orderBy: [{ articleId: 'asc' }, { createdAt: 'desc' }],
      select: { id: true },
    });

    return this.prisma.editorialAgentRun.findMany({
      where: { id: { in: latest.map(({ id }) => id) } },
      include: withResults,
    });
  }

  async resolveFinding(
    id: string,
    resolved: boolean
  ): Promise<EditorialAgentFinding> {
    const finding = await this.prisma.editorialAgentFinding.findUnique({
      where: { id },
    });

    if (!finding) {
      throw new NotFoundException(`Finding with id ${id} not found`);
    }

    return this.prisma.editorialAgentFinding.update({
      where: { id },
      data: { resolvedAt: resolved ? new Date() : null },
    });
  }

  async placement(runId: string, revisionId: string): Promise<RunPlacement> {
    const run = await this.prisma.editorialAgentRun.findUnique({
      where: { id: runId },
      include: { ...withResults, articleRevision: true },
    });

    if (!run) {
      throw new NotFoundException(`Review with id ${runId} not found`);
    }

    const current = await this.prisma.articleRevision.findFirst({
      where: { id: revisionId, articleId: run.articleId },
    });

    if (!current) {
      throw new NotFoundException(
        `Version ${revisionId} of the reviewed article not found`
      );
    }

    const reviewed = run.articleRevision;

    if (!reviewed) {
      return {
        runId,
        positions: [],
        changedFindingIds: [],
        newTextShare: 100,
      };
    }

    return {
      runId,
      positions: placeBlocks(reviewed.blocks, current.blocks),
      changedFindingIds: changedQuotes(
        run.subAgentRuns.flatMap(({ findings }) => findings),
        reviewed,
        current
      ).map(({ id }) => id),
      newTextShare: newTextShare(reviewed, current),
    };
  }

  async draftChange(
    findingId: string,
    blocks: readonly string[],
    block: number | null = null
  ): Promise<DraftedChange> {
    const finding = await this.prisma.editorialAgentFinding.findUnique({
      where: { id: findingId },
    });

    if (!finding) {
      throw new NotFoundException(`Finding with id ${findingId} not found`);
    }

    if (!finding.suggestion) {
      throw new BadRequestException('The finding has no suggestion.');
    }

    const text = blocks.join('');

    if (!text.trim()) {
      throw new BadRequestException('The article has no text to change.');
    }

    if (text.length > MAX_CHANGE_TEXT_LENGTH) {
      throw new BadRequestException('The article is too long to change.');
    }

    const agent = await this.agents.getAgent();
    const provider = await this.chat.resolveProvider(agent.providerId);
    const answer = await this.chat.complete(
      provider.id,
      buildChangeRequest(
        { prompt: agent.prompt, rules: activeRules(agent.rules) },
        finding,
        blocks,
        block
      )
    );

    return parseChangeAnswer(answer.text, blocks.length);
  }

  /** Words a finding the newsroom does not want any more as a rule. */
  async draftRule(findingId: string): Promise<string> {
    const finding = await this.prisma.editorialAgentFinding.findUnique({
      where: { id: findingId },
      include: { subAgentRun: { select: { name: true } } },
    });

    if (!finding) {
      throw new NotFoundException(`Finding with id ${findingId} not found`);
    }

    const agent = await this.agents.getAgent();
    const provider = await this.chat.resolveProvider(agent.providerId);
    const answer = await this.chat.complete(
      provider.id,
      buildRuleDraftRequest(activeRules(agent.rules), {
        ...finding,
        subAgent: finding.subAgentRun.name,
      })
    );

    return parseRuleDraft(answer.text);
  }

  private async isRunning(id: string): Promise<boolean> {
    const run = await this.prisma.editorialAgentRun.findUnique({
      where: { id },
      select: { status: true },
    });

    return run?.status === EditorialAgentRunStatus.RUNNING;
  }

  private async runSubAgent(
    subAgentRun: EditorialSubAgentRun,
    job: EditorialAgentRunJob,
    signal: AbortSignal
  ): Promise<boolean> {
    try {
      const subAgent = job.subAgents.find(
        ({ id }) => id === subAgentRun.subAgentId
      );

      if (!subAgent) {
        throw new Error(RUN_INTERRUPTED);
      }

      const answer = await this.chat.complete(job.providerId, {
        ...buildSubAgentRequest(job.agent, subAgent, job.reviewText),
        signal,
      });
      const { summary, findings } = parseSubAgentAnswer(
        answer.text,
        job.blockIndexes
      );

      // Finds nothing to update once the review was stopped.
      await this.prisma.editorialSubAgentRun.update({
        where: { id: subAgentRun.id, status: EditorialAgentRunStatus.RUNNING },
        data: {
          status: EditorialAgentRunStatus.COMPLETED,
          finishedAt: new Date(),
          summary,
          model: answer.model,
          findings: {
            createMany: {
              data: findings.map((finding, position) => ({
                position,
                ...finding,
              })),
            },
          },
        },
      });

      return true;
    } catch (error) {
      if (signal.aborted) {
        return false;
      }

      this.logger.warn(
        `Sub-agent "${subAgentRun.name}" of run ${subAgentRun.runId} failed: ${describeError(error)}`
      );

      await this.prisma.editorialSubAgentRun.updateMany({
        where: { id: subAgentRun.id, status: EditorialAgentRunStatus.RUNNING },
        data: {
          status: EditorialAgentRunStatus.FAILED,
          finishedAt: new Date(),
          error: describeError(error).slice(0, MAX_ERROR_LENGTH),
        },
      });

      return false;
    }
  }

  private async closeReview(
    runId: string,
    job: EditorialAgentRunJob,
    signal: AbortSignal
  ): Promise<string | null> {
    try {
      const subAgentRuns = await this.prisma.editorialSubAgentRun.findMany({
        where: { runId, status: EditorialAgentRunStatus.COMPLETED },
        ...withResults.subAgentRuns,
      });
      const findings = subAgentRuns.flatMap(({ name, findings }) =>
        findings.map(finding => ({ ...finding, subAgent: name }))
      );
      const answer = await this.chat.complete(job.providerId, {
        ...buildClosingRequest(job.agent, job.reviewText, findings),
        signal,
      });
      const { summary, ratings } = parseClosingAnswer(
        answer.text,
        findings.length
      );

      await this.prisma.$transaction(
        findings.flatMap(({ id, relevance }, index) => {
          const rating = ratings.get(index + 1);

          return rating === undefined || rating === relevance ?
              []
            : [
                this.prisma.editorialAgentFinding.update({
                  where: { id },
                  data: { relevance: rating },
                }),
              ];
        })
      );

      return summary;
    } catch (error) {
      if (!signal.aborted) {
        this.logger.warn(
          `Review ${runId} could not be summarised: ${describeError(error)}`
        );
      }

      return null;
    }
  }

  private async expireStaleRuns() {
    const now = new Date();
    const stale = {
      status: EditorialAgentRunStatus.RUNNING,
      createdAt: { lt: new Date(now.getTime() - STALE_RUN_AFTER_MS) },
    };

    await this.prisma.$transaction([
      this.prisma.editorialSubAgentRun.updateMany({
        where: { status: EditorialAgentRunStatus.RUNNING, run: stale },
        data: {
          status: EditorialAgentRunStatus.FAILED,
          finishedAt: now,
          error: RUN_INTERRUPTED,
        },
      }),
      this.prisma.editorialAgentRun.updateMany({
        where: {
          ...stale,
          subAgentRuns: { some: { status: EditorialAgentRunStatus.COMPLETED } },
        },
        data: { status: EditorialAgentRunStatus.COMPLETED, finishedAt: now },
      }),
      this.prisma.editorialAgentRun.updateMany({
        where: stale,
        data: { status: EditorialAgentRunStatus.FAILED, finishedAt: now },
      }),
    ]);
  }

  private async abandon(runId: string, error: unknown) {
    this.logger.error(
      `Review ${runId} stopped unexpectedly: ${describeError(error)}`
    );

    const data = {
      status: EditorialAgentRunStatus.FAILED,
      finishedAt: new Date(),
    };

    await this.prisma
      .$transaction([
        this.prisma.editorialSubAgentRun.updateMany({
          where: { runId, status: EditorialAgentRunStatus.RUNNING },
          data: { ...data, error: RUN_INTERRUPTED },
        }),
        this.prisma.editorialAgentRun.updateMany({
          where: { id: runId, status: EditorialAgentRunStatus.RUNNING },
          data,
        }),
      ])
      .catch(updateError =>
        this.logger.error(
          `Review ${runId} could not be marked as failed: ${describeError(updateError)}`
        )
      );
  }
}
