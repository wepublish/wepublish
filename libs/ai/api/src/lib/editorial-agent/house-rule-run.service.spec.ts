import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { EditorialHouseRuleRunStatus, PrismaClient } from '@prisma/client';
import type { Mock } from 'vitest';

import { CHAT_REQUEST_TIMEOUT_MS } from '../chat/ai-chat.model';
import { AiChatService } from '../chat/ai-chat.service';
import { EditorialAgentService } from './editorial-agent.service';
import {
  ENOUGH_ARTICLES,
  HouseRuleRunService,
  INTERRUPTED,
  MAX_ARTICLES,
  RETRY_AFTER_MS,
  STALE_AFTER_MS,
} from './house-rule-run.service';
import { ARTICLES_PER_BATCH } from './house-rules';

const NOW = new Date('2026-12-27T12:00:00Z');
const actor = { userId: 'user-1', apiTokenId: null };

const { RUNNING, COMPLETED, FAILED, STOPPED } = EditorialHouseRuleRunStatus;

type Row = Record<string, unknown>;

const PUBLISHED_AT = new Date('2026-03-04T10:00:00Z');

const published = (
  articleId: string,
  text = `Text von ${articleId}`,
  publishedAt = PUBLISHED_AT
) => ({
  articleId,
  article: { publishedAt, tags: [{ tagId: 'tag-1' }] },
  articleRevision: {
    id: `revision-${articleId}`,
    authors: [{ authorId: 'author-1' }],
    preTitle: null,
    title: `Titel ${articleId}`,
    lead: null,
    publishedAt,
    blocks: [
      {
        type: 'richText',
        richText: {
          type: 'doc',
          content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
        },
      },
    ],
  },
});

const observations = (...rules: string[]) => ({
  text: JSON.stringify({
    observations: rules.map(rule => ({
      rule,
      articles: [1, 2],
      example: null,
    })),
  }),
  model: 'small-model',
});

const merged = (...rules: { rule: string; observations: number[] }[]) => ({
  text: JSON.stringify({ rules }),
  model: 'small-model',
});

const refusedWith = (code: string) =>
  Object.assign(new Error('Prisma refused it'), { code });

const isMerge = ({ system }: { system: string }) =>
  system.includes('draw up the rules');

describe('HouseRuleRunService', () => {
  let service: HouseRuleRunService;
  let articles: ReturnType<typeof published>[];
  let run: Row;
  let batches: Row[];
  let stored: Row[];
  let chat: { resolveProvider: Mock; complete: Mock };
  let agents: { getAgent: Mock; getHouseRuleAgent: Mock };
  let prisma: Record<string, Record<string, Mock>> & {
    $transaction: Mock;
    $queryRaw: Mock;
  };

  const applyTo = (row: Row, data: Row) => {
    for (const [key, value] of Object.entries(data)) {
      row[key] =
        value && typeof value === 'object' && 'increment' in value ?
          (row[key] as number) + (value.increment as number)
        : value;
    }
  };
  const readRequests = () =>
    chat.complete.mock.calls.filter(([, request]) => !isMerge(request));
  const mergeRequests = () =>
    chat.complete.mock.calls.filter(([, request]) => isMerge(request));
  const proposals = () =>
    prisma['editorialAgentRule']['createMany'].mock.calls.flatMap(
      ([{ data }]) => data
    );
  const settled = () => vi.advanceTimersByTimeAsync(RETRY_AFTER_MS * 20);

  beforeEach(async () => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);

    articles = Array.from({ length: ARTICLES_PER_BATCH + 2 }, (_, index) =>
      published(`article-${index}`)
    );
    run = {};
    batches = [];
    stored = [];
    chat = {
      resolveProvider: vi.fn().mockResolvedValue({ id: 'cheap' }),
      complete: vi.fn(async (_: string, request: { system: string }) =>
        isMerge(request) ?
          merged({ rule: 'Doppelpunkt', observations: [1, 2] })
        : observations('Gendern mit Doppelpunkt')
      ),
    };
    agents = {
      getAgent: vi.fn().mockResolvedValue({
        id: 'agent-1',
        rules: [
          { text: 'Gilt', active: true, proposed: false },
          { text: 'Abgelehnt', active: false, proposed: false },
          { text: 'Alter Vorschlag', active: false, proposed: true },
        ],
      }),
      getHouseRuleAgent: vi.fn().mockResolvedValue({
        id: 'agent-2',
        prompt: 'Finde Hausregeln.',
        providerId: 'cheap',
      }),
    };

    prisma = {
      $queryRaw: vi.fn(async () =>
        articles.map(({ articleRevision: { id } }) => ({ id, size: 100 }))
      ),
      $transaction: vi.fn(
        async (
          work: Promise<unknown>[] | ((tx: unknown) => Promise<unknown>)
        ) => (typeof work === 'function' ? work(prisma) : Promise.all(work))
      ),
      articleRevisionPublished: {
        count: vi.fn(async () => articles.length),
        findMany: vi.fn(async ({ where, take }) =>
          articles
            .filter(
              ({ articleId, article: { publishedAt } }) =>
                (!where.articleId || where.articleId.in.includes(articleId)) &&
                (!where.article?.publishedAt ||
                  publishedAt >= where.article.publishedAt.gte)
            )
            .slice(0, take)
        ),
      },
      editorialAgentRule: {
        deleteMany: vi.fn().mockResolvedValue({ count: 0 }),
        createMany: vi.fn().mockResolvedValue({ count: 0 }),
      },
      editorialHouseRuleRun: {
        findFirst: vi.fn(async ({ where }) =>
          !run['id'] || (where.status && where.status !== run['status']) ?
            null
          : { ...run }
        ),
        findUnique: vi.fn(async ({ where }) =>
          where.id === run['id'] ? { ...run } : null
        ),
        create: vi.fn(async ({ data }) => {
          const { batches: nested, ...rest } = data;

          run = {
            id: 'run-1',
            status: RUNNING,
            attempt: 1,
            processedArticles: 0,
            skippedArticles: 0,
            ...rest,
          };
          batches = nested.createMany.data.map((batch: Row, index: number) => ({
            id: `batch-${index}`,
            runId: 'run-1',
            readAt: null,
            readArticles: 0,
            ...batch,
          }));

          return { ...run };
        }),
        update: vi.fn(async ({ data }) => {
          applyTo(run, data);

          return { ...run };
        }),
        updateMany: vi.fn(async ({ where, data }) => {
          const hit =
            (!where.id || where.id === run['id']) &&
            (!where.status || where.status === run['status']) &&
            (!where.attempt || where.attempt === run['attempt']) &&
            (!where.modifiedAt ||
              ((run['modifiedAt'] as Date) ?? NOW) < where.modifiedAt.lt);

          if (hit) {
            applyTo(run, data);
          }

          return { count: hit ? 1 : 0 };
        }),
      },
      editorialHouseRuleBatch: {
        findMany: vi.fn(async ({ where }) =>
          batches.filter(({ readAt }) =>
            where.readAt === null ? readAt === null : readAt !== null
          )
        ),
        updateMany: vi.fn(async ({ where, data }) => {
          const batch = batches.find(
            ({ id, readAt }) => id === where.id && readAt === where.readAt
          );

          if (batch) {
            applyTo(batch, data);
          }

          return { count: batch ? 1 : 0 };
        }),
      },
      editorialHouseRuleObservation: {
        createMany: vi.fn(async ({ data }) => {
          stored.push(...data);
        }),
        findMany: vi.fn(async () => stored),
      },
    } as unknown as typeof prisma;

    const module = await Test.createTestingModule({
      providers: [
        HouseRuleRunService,
        { provide: PrismaClient, useValue: prisma },
        { provide: EditorialAgentService, useValue: agents },
        { provide: AiChatService, useValue: chat },
      ],
    }).compile();

    service = module.get(HouseRuleRunService);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('a pass over the archive', () => {
    it('answers at once, reads every article once and suggests what it found', async () => {
      await expect(service.start(actor)).resolves.toMatchObject({
        id: 'run-1',
        status: RUNNING,
        articleCount: articles.length,
        startedByUserId: 'user-1',
      });

      await settled();

      expect(readRequests()).toHaveLength(2);
      const read = readRequests()
        .map(([, { user }]) => user)
        .join();
      for (const { articleId } of articles) {
        expect(read.split(`Text von ${articleId}\n`)).toHaveLength(2);
      }
      expect(mergeRequests()).toHaveLength(1);
      expect(run).toMatchObject({
        status: COMPLETED,
        finishedAt: expect.any(Date),
        model: 'small-model',
        processedArticles: articles.length,
        skippedArticles: 0,
        error: null,
      });
      expect(proposals()).toEqual([
        {
          agentId: 'agent-1',
          text: 'Doppelpunkt',
          active: false,
          proposed: true,
          seenInArticles: 4,
          readArticles: articles.length,
          examples: [],
          createdByUserId: 'user-1',
          createdByApiTokenId: null,
        },
      ]);
    });

    it('leaves out what was taken over from other media', async () => {
      await service.start(actor);

      for (const [{ where }] of prisma['articleRevisionPublished']['count'].mock
        .calls) {
        expect(where).toMatchObject({ article: { peerId: null } });
      }
      expect(
        prisma['articleRevisionPublished']['findMany'].mock.calls[0][0].where
      ).toMatchObject({ article: { peerId: null } });
    });

    it('reads a selection of the last two years when there are many', async () => {
      const recent = Array.from({ length: 230 }, (_, index) =>
        published(`neu-${index}`)
      );
      const old = Array.from({ length: 40 }, (_, index) =>
        published(`alt-${index}`, 'Alt', new Date('2024-12-26T10:00:00Z'))
      );
      articles = [...recent, ...old];

      await service.start(actor);

      const chosen = batches.flatMap(
        ({ articleIds }) => articleIds as string[]
      );

      expect(run['articleCount']).toBe(MAX_ARTICLES);
      expect(new Set(chosen).size).toBe(MAX_ARTICLES);
      expect(chosen.every(id => id.startsWith('neu-'))).toBe(true);
    });

    it('goes further back when little was published in the last two years', async () => {
      articles = [
        published('neu'),
        ...Array.from({ length: 300 }, (_, index) =>
          published(`alt-${index}`, 'Alt', new Date('2023-05-01T10:00:00Z'))
        ),
      ];

      await service.start(actor);

      expect(run['articleCount']).toBe(ENOUGH_ARTICLES);
      expect(batches.flatMap(({ articleIds }) => articleIds)).toContain('neu');
    });

    it('uses the integration of its own', async () => {
      await service.start(actor);
      await settled();

      expect(chat.resolveProvider).toHaveBeenCalledWith('cheap');
      expect(chat.complete.mock.calls.every(([id]) => id === 'cheap')).toBe(
        true
      );
    });

    it('replaces open suggestions and does not repeat what has been decided', async () => {
      await service.start(actor);
      await settled();

      expect(prisma['editorialAgentRule']['deleteMany']).toHaveBeenCalledWith({
        where: { agentId: 'agent-1', proposed: true },
      });
      const [[, { user }]] = mergeRequests();
      expect(user).toContain('- Gilt\n- Abgelehnt\n');
      expect(user).not.toContain('Alter Vorschlag');
    });

    it('does not suggest what it saw in a single article', async () => {
      chat.complete.mockImplementation(async (_, request) =>
        isMerge(request) ?
          merged({ rule: 'Einzelfall', observations: [1] })
        : {
            text: JSON.stringify({
              observations: [
                { rule: 'Einzelfall', articles: [1], example: null },
              ],
            }),
            model: 'small-model',
          }
      );

      await service.start(actor);
      await settled();

      expect(run['status']).toBe(COMPLETED);
      expect(proposals()).toEqual([]);
    });

    it('skips articles without a text and asks nothing for a batch of them', async () => {
      articles = [published('leer', ''), published('auch-leer', '')].map(
        article => ({
          ...article,
          articleRevision: { ...article.articleRevision, title: '' },
        })
      );

      await service.start(actor);
      await settled();

      expect(chat.complete).not.toHaveBeenCalled();
      expect(run).toMatchObject({ status: COMPLETED, processedArticles: 2 });
    });
  });

  it('hands back the pass that is running instead of paying for a second one', async () => {
    await service.start(actor);
    await service.start(actor);

    expect(prisma['editorialHouseRuleRun']['create']).toHaveBeenCalledTimes(1);
  });

  it('hands back the pass somebody else started at the same moment', async () => {
    prisma['editorialHouseRuleRun']['create'].mockImplementationOnce(
      async () => {
        run = { id: 'run-other', status: RUNNING, attempt: 1 };

        throw refusedWith('P2002');
      }
    );

    await expect(service.start(actor)).resolves.toMatchObject({
      id: 'run-other',
    });
    await settled();

    expect(chat.complete).not.toHaveBeenCalled();
  });

  it('refuses to start without published articles', async () => {
    articles = [];

    await expect(service.start(actor)).rejects.toThrow(
      'There are no published articles to read.'
    );
  });

  describe('when the model does not answer', () => {
    it('tries again after a while', async () => {
      chat.complete.mockRejectedValueOnce(new Error('429 slow down'));

      await service.start(actor);
      await settled();

      expect(run).toMatchObject({ status: COMPLETED, skippedArticles: 0 });
      expect(readRequests()).toHaveLength(3);
    });

    it('goes on without a batch it cannot get an answer for, and says so', async () => {
      chat.complete.mockImplementation(async (_, request) => {
        if (isMerge(request)) {
          return merged({ rule: 'Doppelpunkt', observations: [1] });
        }

        if (request.user.includes('Text von article-0\n')) {
          throw new Error('refused');
        }

        return observations('Gendern mit Doppelpunkt');
      });

      await service.start(actor);
      await settled();

      expect(run).toMatchObject({
        status: COMPLETED,
        processedArticles: articles.length,
        skippedArticles: ARTICLES_PER_BATCH,
      });
      expect(proposals()[0]).toMatchObject({ readArticles: 2 });
    });

    it('gives up after a few failures in a row instead of trying the whole archive', async () => {
      articles = Array.from({ length: ARTICLES_PER_BATCH * 30 }, (_, index) =>
        published(`article-${index}`)
      );
      chat.complete.mockRejectedValue(new Error('no credit left'));

      await service.start(actor);
      await settled();

      expect(run).toMatchObject({ status: FAILED, error: 'no credit left' });
      expect(readRequests().length).toBeLessThan(15);
      expect(prisma['editorialAgentRule']['deleteMany']).not.toHaveBeenCalled();
    });
  });

  describe('resume', () => {
    it('reads only what is missing', async () => {
      chat.complete.mockImplementation(async (_, request) => {
        if (isMerge(request)) {
          throw new Error('down');
        }

        return observations('Gendern mit Doppelpunkt');
      });
      await service.start(actor);
      await settled();
      expect(run).toMatchObject({ status: FAILED, error: 'down' });

      batches[1]['readAt'] = null;
      chat.complete.mockClear();
      chat.complete.mockImplementation(async (_, request) =>
        isMerge(request) ?
          merged({ rule: 'Doppelpunkt', observations: [1] })
        : observations('Gendern mit Doppelpunkt')
      );

      await expect(service.resume('run-1')).resolves.toMatchObject({
        status: RUNNING,
        error: null,
        attempt: 2,
        processedArticles: ARTICLES_PER_BATCH,
        skippedArticles: 0,
      });
      await settled();

      expect(readRequests()).toHaveLength(1);
      expect(run).toMatchObject({
        status: COMPLETED,
        processedArticles: articles.length,
      });
    });

    it('makes rules of what was read when only a batch the model refuses is left', async () => {
      let mergeWorks = false;

      chat.complete.mockImplementation(async (_, request) => {
        if (isMerge(request)) {
          if (!mergeWorks) {
            throw new Error('down');
          }

          return merged({ rule: 'Doppelpunkt', observations: [1] });
        }

        if (request.user.includes('Text von article-0\n')) {
          throw new Error('refused');
        }

        return observations('Gendern mit Doppelpunkt');
      });
      await service.start(actor);
      await settled();
      expect(run).toMatchObject({ status: FAILED, error: 'down' });

      mergeWorks = true;
      await service.resume('run-1');
      await settled();

      expect(run).toMatchObject({
        status: COMPLETED,
        skippedArticles: ARTICLES_PER_BATCH,
      });
      expect(proposals()).toHaveLength(1);
    });

    it.each(['P2002', 'P2025'])(
      'does not go on beside a start that was quicker (%s)',
      async code => {
        await service.start(actor);
        await service.stop('run-1');
        await settled();
        chat.complete.mockClear();
        prisma['editorialHouseRuleRun']['update'].mockRejectedValueOnce(
          refusedWith(code)
        );

        await expect(service.resume('run-1')).rejects.toThrow(
          BadRequestException
        );
        await settled();

        expect(chat.complete).not.toHaveBeenCalled();
      }
    );

    it('only goes on from the state it has seen', async () => {
      await service.start(actor);
      await service.stop('run-1');
      await service.resume('run-1');

      expect(
        prisma['editorialHouseRuleRun']['update'].mock.calls[0][0].where
      ).toEqual({ id: 'run-1', status: STOPPED, attempt: 1 });
    });

    it('refuses a pass that is running or done, or that is not there', async () => {
      await service.start(actor);
      await expect(service.resume('run-1')).rejects.toThrow(
        BadRequestException
      );
      await settled();
      await expect(service.resume('run-1')).rejects.toThrow(
        BadRequestException
      );
      await expect(service.resume('gone')).rejects.toThrow(NotFoundException);
    });
  });

  describe('stop', () => {
    it('sends no further request and suggests nothing', async () => {
      articles = Array.from({ length: ARTICLES_PER_BATCH * 10 }, (_, index) =>
        published(`article-${index}`)
      );
      chat.complete.mockImplementation(
        () =>
          new Promise(resolve =>
            setTimeout(() => resolve(observations('Regel')), 1000)
          )
      );

      await service.start(actor);
      await vi.advanceTimersByTimeAsync(500);
      const sent = chat.complete.mock.calls.length;

      await expect(service.stop('run-1')).resolves.toMatchObject({
        status: STOPPED,
      });
      await settled();

      expect(chat.complete).toHaveBeenCalledTimes(sent);
      expect(run['status']).toBe(STOPPED);
      expect(proposals()).toEqual([]);
      // What was on its way is paid for, so it is kept.
      expect(stored.length).toBe(sent);
    });

    it('leaves the reading to the new start when it goes on right away', async () => {
      articles = Array.from({ length: ARTICLES_PER_BATCH * 10 }, (_, index) =>
        published(`article-${index}`)
      );
      chat.complete.mockImplementation(
        (_: string, request: { system: string }) =>
          new Promise(resolve =>
            setTimeout(
              () =>
                resolve(
                  isMerge(request) ?
                    merged({ rule: 'Regel', observations: [1] })
                  : observations('Regel')
                ),
              1000
            )
          )
      );

      await service.start(actor);
      await vi.advanceTimersByTimeAsync(500);
      await service.stop('run-1');
      await service.resume('run-1');
      await settled();

      expect(run).toMatchObject({
        status: COMPLETED,
        processedArticles: articles.length,
      });
      expect(mergeRequests()).toHaveLength(1);
      expect(readRequests()).toHaveLength(10);
      expect(stored).toHaveLength(10);
    });

    it('keeps only the first answer for a batch another server has read as well', async () => {
      chat.complete.mockImplementation(async (_, request) => {
        if (isMerge(request)) {
          return merged({ rule: 'Regel', observations: [1] });
        }

        batches[0]['readAt'] ??= NOW;

        return observations('Regel');
      });

      await service.start(actor);
      await settled();

      expect(stored.map(({ batchId }) => batchId)).toEqual(['batch-1']);
      expect(run).toMatchObject({
        status: COMPLETED,
        processedArticles: articles.length,
      });
    });
  });

  describe('latest', () => {
    it('waits for a request that is asked twice', () => {
      expect(STALE_AFTER_MS).toBeGreaterThan(
        2 * CHAT_REQUEST_TIMEOUT_MS + RETRY_AFTER_MS
      );
    });

    it('ends a pass that has stood still, so it can go on', async () => {
      run = {
        id: 'run-1',
        status: RUNNING,
        attempt: 1,
        modifiedAt: new Date(NOW.getTime() - STALE_AFTER_MS - 1),
      };

      await expect(service.latest()).resolves.toMatchObject({
        status: FAILED,
        error: INTERRUPTED,
      });
    });
  });

  describe('estimate', () => {
    it('says what is read and what it takes, and asks no AI', async () => {
      const { requestCount, inputTokens, ...selection } =
        await service.estimate();

      expect(selection).toEqual({
        articleCount: articles.length,
        publishedCount: articles.length,
        since: PUBLISHED_AT,
      });
      expect(requestCount).toBe(3);
      expect(inputTokens).toBeGreaterThan(0);
      expect(chat.complete).not.toHaveBeenCalled();
    });

    it('is about the selection when there are many', async () => {
      articles = Array.from({ length: 400 }, (_, index) =>
        published(`article-${index}`)
      );

      await expect(service.estimate()).resolves.toMatchObject({
        articleCount: MAX_ARTICLES,
        publishedCount: 400,
      });
    });

    it('is nothing for an empty archive', async () => {
      articles = [];

      await expect(service.estimate()).resolves.toMatchObject({
        articleCount: 0,
        publishedCount: 0,
        since: null,
      });
    });
  });
});
