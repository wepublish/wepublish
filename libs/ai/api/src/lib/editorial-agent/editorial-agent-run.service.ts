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

import { AiChatService } from '../chat/ai-chat.service';
import { renderReviewText, toReviewBlocks } from './article-text';
import {
  buildChangeRequest,
  type DraftedChange,
  parseChangeAnswer,
} from './change';
import { buildClosingRequest, parseClosingAnswer } from './closing';
import { EditorialAgentService } from './editorial-agent.service';
import { parseSubAgentAnswer } from './findings';
import { buildSubAgentRequest, renderReference } from './prompts';

export type EditorialSubAgentRunWithFindings = EditorialSubAgentRun & {
  findings: EditorialAgentFinding[];
};

export type EditorialAgentRunWithResults = EditorialAgentRun & {
  subAgentRuns: EditorialSubAgentRunWithFindings[];
};

export type EditorialAgentRunActor = {
  userId: string;
  apiTokenId: string | null;
};

export type EditorialAgentRunJob = {
  articleId: string;
  providerId: string;
  agent: { prompt: string; rules: string[] };
  subAgents: Pick<
    EditorialSubAgent,
    'id' | 'name' | 'prompt' | 'usePreviousPublications'
  >[];
  reviewText: string;
  blockIndexes: number[];
  authorIds: string[];
};

export const STALE_RUN_AFTER_MS = 15 * 60_000;
export const RUN_INTERRUPTED =
  'The review was interrupted before this sub-agent answered.';

export const MAX_CHANGE_TEXT_LENGTH = 200_000;

const REFERENCE_PUBLICATIONS = 3;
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

    const running = await this.prisma.editorialAgentRun.findFirst({
      where: { articleId, status: EditorialAgentRunStatus.RUNNING },
      orderBy: { createdAt: 'desc' },
      include: withResults,
    });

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
      throw new BadRequestException(
        'No sub-agent of the editorial agent is active.'
      );
    }

    const provider = await this.chat.resolveProvider(agent.providerId);

    const run = await this.prisma.editorialAgentRun.create({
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
    });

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
      authorIds: revision.authors.map(({ authorId }) => authorId),
    }).catch(error => this.abandon(run.id, error));

    return run;
  }

  async execute(
    run: EditorialAgentRunWithResults,
    job: EditorialAgentRunJob
  ): Promise<void> {
    let reference: Promise<string | null> | undefined;
    const loadReference = () => (reference ??= this.loadReference(job));

    const succeeded = await Promise.all(
      run.subAgentRuns.map(subAgentRun =>
        this.runSubAgent(subAgentRun, job, loadReference)
      )
    );

    const completed = succeeded.some(Boolean);
    const summary = completed ? await this.closeReview(run.id, job) : null;

    await this.prisma.editorialAgentRun.update({
      where: { id: run.id },
      data: {
        status:
          completed ?
            EditorialAgentRunStatus.COMPLETED
          : EditorialAgentRunStatus.FAILED,
        finishedAt: new Date(),
        summary,
      },
    });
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

  private async runSubAgent(
    subAgentRun: EditorialSubAgentRun,
    job: EditorialAgentRunJob,
    loadReference: () => Promise<string | null>
  ): Promise<boolean> {
    try {
      const subAgent = job.subAgents.find(
        ({ id }) => id === subAgentRun.subAgentId
      );

      if (!subAgent) {
        throw new Error(RUN_INTERRUPTED);
      }

      const answer = await this.chat.complete(
        job.providerId,
        buildSubAgentRequest(
          job.agent,
          subAgent,
          job.reviewText,
          subAgent.usePreviousPublications ? await loadReference() : null
        )
      );
      const { summary, findings } = parseSubAgentAnswer(
        answer.text,
        job.blockIndexes
      );

      await this.prisma.editorialSubAgentRun.update({
        where: { id: subAgentRun.id },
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
      this.logger.warn(
        `Sub-agent "${subAgentRun.name}" of run ${subAgentRun.runId} failed: ${describeError(error)}`
      );

      await this.prisma.editorialSubAgentRun.update({
        where: { id: subAgentRun.id },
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
    job: EditorialAgentRunJob
  ): Promise<string | null> {
    try {
      const subAgentRuns = await this.prisma.editorialSubAgentRun.findMany({
        where: { runId, status: EditorialAgentRunStatus.COMPLETED },
        ...withResults.subAgentRuns,
      });
      const findings = subAgentRuns.flatMap(({ name, findings }) =>
        findings.map(finding => ({ ...finding, subAgent: name }))
      );
      const answer = await this.chat.complete(
        job.providerId,
        buildClosingRequest(job.agent, job.reviewText, findings)
      );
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
      this.logger.warn(
        `Review ${runId} could not be summarised: ${describeError(error)}`
      );

      return null;
    }
  }

  private async loadReference({
    articleId,
    authorIds,
  }: EditorialAgentRunJob): Promise<string | null> {
    const byAuthors =
      authorIds.length ? await this.publications(articleId, authorIds) : [];
    const publications =
      byAuthors.length ? byAuthors : await this.publications(articleId);

    return renderReference(
      publications.map(
        ({ articleRevision: { title, lead, publishedAt, blocks } }) => ({
          title,
          publishedAt,
          text: [
            title?.trim(),
            lead?.trim(),
            ...toReviewBlocks(blocks).map(({ text }) => text),
          ]
            .filter(Boolean)
            .join('\n\n'),
        })
      ),
      byAuthors.length > 0
    );
  }

  private publications(articleId: string, authorIds?: string[]) {
    return this.prisma.articleRevisionPublished.findMany({
      where: {
        articleId: { not: articleId },
        ...(authorIds ?
          {
            articleRevision: {
              authors: { some: { authorId: { in: authorIds } } },
            },
          }
        : {}),
      },
      orderBy: { articleRevision: { publishedAt: 'desc' } },
      take: REFERENCE_PUBLICATIONS,
      include: { articleRevision: true },
    });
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

    await this.prisma.editorialAgentRun
      .update({
        where: { id: runId },
        data: {
          status: EditorialAgentRunStatus.FAILED,
          finishedAt: new Date(),
        },
      })
      .catch(updateError =>
        this.logger.error(
          `Review ${runId} could not be marked as failed: ${describeError(updateError)}`
        )
      );
  }
}
