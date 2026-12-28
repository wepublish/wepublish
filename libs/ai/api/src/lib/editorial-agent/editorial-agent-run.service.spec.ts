import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  EditorialAgentFindingSeverity,
  EditorialAgentRunStatus,
  PrismaClient,
} from '@prisma/client';
import { Mock } from 'vitest';

import {
  type AiChatRequest,
  CHAT_REQUEST_TIMEOUT_MS,
} from '../chat/ai-chat.model';
import { AiChatService } from '../chat/ai-chat.service';
import { EditorialAgentService } from './editorial-agent.service';
import {
  EditorialAgentRunService,
  MAX_ARTICLES_AT_ONCE,
  MAX_CHANGE_TEXT_LENGTH,
  RUN_INTERRUPTED,
  STALE_RUN_AFTER_MS,
} from './editorial-agent-run.service';
import { SUB_AGENT_ANSWER_INSTRUCTIONS } from './findings';

const NOW = new Date('2026-12-15T12:00:00Z');

const subAgent = (overrides: Record<string, unknown> = {}) => ({
  id: 'sub-spelling',
  agentId: 'agent-1',
  key: 'spelling',
  name: 'Rechtschreibung',
  description: null,
  prompt: 'Prüfe die Rechtschreibung.',
  active: true,
  position: 0,
  ...overrides,
});

const agent = (subAgents = [subAgent()]) => ({
  id: 'agent-1',
  key: 'default',
  name: 'Redigier-Assistent',
  prompt: 'Du bist der Redigier-Assistent.',
  providerId: 'claude',
  subAgents,
  rules: [],
});

const revision = (overrides: Record<string, unknown> = {}) => ({
  id: 'revision-draft',
  preTitle: null,
  title: 'Der Wolf ist zurück',
  lead: 'Im Calancatal wurde ein Rudel gesichtet.',
  publishedAt: null,
  blocks: [
    { type: 'image', caption: '' },
    {
      type: 'richText',
      richText: {
        type: 'doc',
        content: [
          {
            type: 'paragraph',
            content: [{ type: 'text', text: 'Der Wolf ist zurük.' }],
          },
        ],
      },
    },
  ],
  authors: [{ authorId: 'author-1', author: { name: 'Anna Muster' } }],
  ...overrides,
});

const article = (overrides: Record<string, unknown> = {}) => ({
  id: 'article-1',
  ArticleRevisionDraft: { articleRevision: revision() },
  ArticleRevisionPending: null,
  ArticleRevisionPublished: null,
  ...overrides,
});

const subAgentRun = (overrides: Record<string, unknown> = {}) => ({
  id: 'sub-run-spelling',
  runId: 'run-1',
  subAgentId: 'sub-spelling',
  name: 'Rechtschreibung',
  position: 0,
  status: EditorialAgentRunStatus.RUNNING,
  findings: [],
  ...overrides,
});

const run = (subAgentRuns = [subAgentRun()]) => ({
  id: 'run-1',
  articleId: 'article-1',
  articleRevisionId: 'revision-draft',
  status: EditorialAgentRunStatus.RUNNING,
  subAgentRuns,
});

const answer = (findings: unknown[], summary = 'Sauberer Text.') => ({
  text: JSON.stringify({ summary, findings }),
  model: 'claude-opus-5-5',
});

const withResults = {
  subAgentRuns: {
    orderBy: { position: 'asc' },
    include: {
      findings: { orderBy: [{ relevance: 'desc' }, { position: 'asc' }] },
    },
  },
};

describe('EditorialAgentRunService', () => {
  let service: EditorialAgentRunService;
  let agents: { getAgent: Mock };
  let chat: { resolveProvider: Mock; complete: Mock };
  let prismaMock: {
    $transaction: Mock;
    article: { findUnique: Mock };
    articleRevision: { findFirst: Mock };
    editorialAgentRun: {
      findFirst: Mock;
      findMany: Mock;
      findUnique: Mock;
      create: Mock;
      updateMany: Mock;
    };
    editorialSubAgentRun: { findMany: Mock; update: Mock; updateMany: Mock };
    editorialAgentFinding: { findUnique: Mock; update: Mock };
  };

  beforeEach(async () => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);

    agents = { getAgent: vi.fn().mockResolvedValue(agent()) };
    chat = {
      resolveProvider: vi.fn().mockResolvedValue({ id: 'claude' }),
      complete: vi.fn().mockResolvedValue(answer([])),
    };
    prismaMock = {
      $transaction: vi.fn((operations: Promise<unknown>[]) =>
        Promise.all(operations)
      ),
      article: { findUnique: vi.fn().mockResolvedValue(article()) },
      articleRevision: { findFirst: vi.fn().mockResolvedValue(null) },
      editorialAgentRun: {
        findFirst: vi.fn().mockResolvedValue(null),
        findMany: vi.fn().mockResolvedValue([]),
        findUnique: vi.fn().mockResolvedValue(run()),
        create: vi.fn().mockResolvedValue(run()),
        updateMany: vi.fn().mockResolvedValue({ count: 0 }),
      },
      editorialSubAgentRun: {
        findMany: vi.fn().mockResolvedValue([subAgentRun()]),
        update: vi.fn().mockResolvedValue({}),
        updateMany: vi.fn().mockResolvedValue({ count: 0 }),
      },
      editorialAgentFinding: {
        findUnique: vi.fn(),
        update: vi.fn(),
      },
    };

    const module = await Test.createTestingModule({
      providers: [
        EditorialAgentRunService,
        { provide: PrismaClient, useValue: prismaMock },
        { provide: EditorialAgentService, useValue: agents },
        { provide: AiChatService, useValue: chat },
      ],
    }).compile();

    service = module.get(EditorialAgentRunService);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('start', () => {
    const actor = { userId: 'user-1', apiTokenId: null };

    beforeEach(() => {
      vi.spyOn(service, 'execute').mockResolvedValue(undefined);
    });

    it('records a run with one entry per active sub-agent and reviews in the background', async () => {
      agents.getAgent.mockResolvedValue(
        agent([
          subAgent(),
          subAgent({ id: 'sub-off', name: 'Aus', active: false, position: 1 }),
          subAgent({ id: 'sub-facts', name: 'Faktencheck', position: 2 }),
        ])
      );

      await expect(service.start('article-1', actor)).resolves.toEqual(run());

      expect(prismaMock.editorialAgentRun.create).toHaveBeenCalledWith({
        data: {
          articleId: 'article-1',
          articleRevisionId: 'revision-draft',
          startedByUserId: 'user-1',
          startedByApiTokenId: null,
          subAgentRuns: {
            create: [
              {
                subAgentId: 'sub-spelling',
                name: 'Rechtschreibung',
                position: 0,
              },
              { subAgentId: 'sub-facts', name: 'Faktencheck', position: 1 },
            ],
          },
        },
        include: withResults,
      });
      expect(chat.resolveProvider).toHaveBeenCalledWith('claude');
      expect(service.execute).toHaveBeenCalledWith(
        run(),
        expect.objectContaining({
          articleId: 'article-1',
          providerId: 'claude',
          blockIndexes: [1],
          reviewText: [
            'Titel: Der Wolf ist zurück',
            'Lead: Im Calancatal wurde ein Rudel gesichtet.',
            'Autor:innen: Anna Muster',
            '',
            '[Block 1 | richText]',
            'Der Wolf ist zurük.',
          ].join('\n'),
        })
      );
    });

    it('hands over the rules that are switched on, oldest first', async () => {
      agents.getAgent.mockResolvedValue({
        ...agent(),
        rules: [
          { id: 'rule-1', text: 'Regel A', active: true },
          { id: 'rule-2', text: 'Regel B', active: false },
          { id: 'rule-3', text: 'Regel C', active: true },
        ],
      });

      await service.start('article-1', actor);

      expect(service.execute).toHaveBeenCalledWith(
        run(),
        expect.objectContaining({
          agent: {
            prompt: 'Du bist der Redigier-Assistent.',
            rules: ['Regel A', 'Regel C'],
          },
        })
      );
    });

    it('records the api key that started it', async () => {
      await service.start('article-1', {
        userId: 'user-1',
        apiTokenId: 'key-1',
      });

      expect(prismaMock.editorialAgentRun.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            startedByUserId: 'user-1',
            startedByApiTokenId: 'key-1',
          }),
        })
      );
    });

    it('reviews the pending revision when there is no draft, and the published one last', async () => {
      prismaMock.article.findUnique.mockResolvedValue(
        article({
          ArticleRevisionDraft: null,
          ArticleRevisionPending: {
            articleRevision: revision({ id: 'revision-pending' }),
          },
          ArticleRevisionPublished: {
            articleRevision: revision({ id: 'revision-published' }),
          },
        })
      );

      await service.start('article-1', actor);

      expect(prismaMock.editorialAgentRun.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            articleRevisionId: 'revision-pending',
          }),
        })
      );

      prismaMock.article.findUnique.mockResolvedValue(
        article({
          ArticleRevisionDraft: null,
          ArticleRevisionPublished: {
            articleRevision: revision({ id: 'revision-published' }),
          },
        })
      );

      await service.start('article-1', actor);

      expect(prismaMock.editorialAgentRun.create).toHaveBeenLastCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            articleRevisionId: 'revision-published',
          }),
        })
      );
    });

    it('hands back the review somebody else started at the same moment', async () => {
      const other = run();
      prismaMock.editorialAgentRun.findFirst
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(other);
      prismaMock.editorialAgentRun.create.mockRejectedValue(
        Object.assign(new Error('Unique constraint failed'), { code: 'P2002' })
      );

      await expect(service.start('article-1', actor)).resolves.toBe(other);
      expect(service.execute).not.toHaveBeenCalled();
    });

    it('hands back the review that is already running instead of starting a second one', async () => {
      const running = run();
      prismaMock.editorialAgentRun.findFirst.mockResolvedValue(running);

      await expect(service.start('article-1', actor)).resolves.toBe(running);

      expect(prismaMock.editorialAgentRun.findFirst).toHaveBeenCalledWith({
        where: {
          articleId: 'article-1',
          status: EditorialAgentRunStatus.RUNNING,
        },
        orderBy: { createdAt: 'desc' },
        include: withResults,
      });
      expect(prismaMock.editorialAgentRun.create).not.toHaveBeenCalled();
      expect(service.execute).not.toHaveBeenCalled();
    });

    it('gives the assistants and the summary their time before it calls a review interrupted', () => {
      expect(STALE_RUN_AFTER_MS).toBeGreaterThan(2 * CHAT_REQUEST_TIMEOUT_MS);
    });

    it('gives up on reviews an API restart left running before it looks for one', async () => {
      await service.start('article-1', actor);

      const stale = {
        status: EditorialAgentRunStatus.RUNNING,
        createdAt: { lt: new Date(NOW.getTime() - STALE_RUN_AFTER_MS) },
      };

      expect(prismaMock.editorialSubAgentRun.updateMany).toHaveBeenCalledWith({
        where: { status: EditorialAgentRunStatus.RUNNING, run: stale },
        data: {
          status: EditorialAgentRunStatus.FAILED,
          finishedAt: NOW,
          error: RUN_INTERRUPTED,
        },
      });
      expect(prismaMock.editorialAgentRun.updateMany.mock.calls).toEqual([
        [
          {
            where: {
              ...stale,
              subAgentRuns: {
                some: { status: EditorialAgentRunStatus.COMPLETED },
              },
            },
            data: {
              status: EditorialAgentRunStatus.COMPLETED,
              finishedAt: NOW,
            },
          },
        ],
        [
          {
            where: stale,
            data: { status: EditorialAgentRunStatus.FAILED, finishedAt: NOW },
          },
        ],
      ]);
      expect(
        prismaMock.editorialAgentRun.updateMany.mock.invocationCallOrder[1]
      ).toBeLessThan(
        prismaMock.editorialAgentRun.findFirst.mock.invocationCallOrder[0]
      );
    });

    it('refuses an article it cannot find', async () => {
      prismaMock.article.findUnique.mockResolvedValue(null);

      await expect(service.start('gone', actor)).rejects.toThrow(
        NotFoundException
      );
    });

    it('refuses an article without any text', async () => {
      prismaMock.article.findUnique.mockResolvedValue(
        article({
          ArticleRevisionDraft: {
            articleRevision: revision({ title: ' ', lead: null, blocks: [] }),
          },
        })
      );

      await expect(service.start('article-1', actor)).rejects.toThrow(
        'The article has no text to review.'
      );
      expect(prismaMock.editorialAgentRun.create).not.toHaveBeenCalled();
    });

    it('refuses to start when every sub-agent is switched off', async () => {
      agents.getAgent.mockResolvedValue(agent([subAgent({ active: false })]));

      await expect(service.start('article-1', actor)).rejects.toThrow(
        'No assistant is switched on for reviews.'
      );
    });

    it('refuses to start without a usable AI integration', async () => {
      chat.resolveProvider.mockRejectedValue(
        new BadRequestException('No AI integration is configured.')
      );

      await expect(service.start('article-1', actor)).rejects.toThrow(
        'No AI integration is configured.'
      );
      expect(prismaMock.editorialAgentRun.create).not.toHaveBeenCalled();
    });

    it('marks the run failed when the review itself throws', async () => {
      vi.mocked(service.execute).mockRejectedValue(new Error('boom'));

      await service.start('article-1', actor);
      await vi.runAllTimersAsync();

      expect(prismaMock.editorialAgentRun.updateMany).toHaveBeenCalledWith({
        where: { id: 'run-1', status: EditorialAgentRunStatus.RUNNING },
        data: { status: EditorialAgentRunStatus.FAILED, finishedAt: NOW },
      });
      expect(prismaMock.editorialSubAgentRun.updateMany).toHaveBeenCalledWith({
        where: { runId: 'run-1', status: EditorialAgentRunStatus.RUNNING },
        data: {
          status: EditorialAgentRunStatus.FAILED,
          finishedAt: NOW,
          error: RUN_INTERRUPTED,
        },
      });
    });
  });

  describe('execute', () => {
    const job = (overrides: Record<string, unknown> = {}) => ({
      articleId: 'article-1',
      providerId: 'claude',
      agent: { prompt: 'Du bist der Redigier-Assistent.' },
      subAgents: [subAgent()],
      reviewText: 'Der Text',
      blockIndexes: [1],
      ...overrides,
    });

    it('asks the model once per sub-agent and stores what it found', async () => {
      chat.complete.mockResolvedValue(
        answer([
          {
            severity: 'warning',
            relevance: 45,
            blockIndex: 1,
            quote: 'zurük',
            message: 'Tippfehler',
            suggestion: 'zurück',
            replacement: 'zurück',
          },
          {
            severity: 'critical',
            blockIndex: 7,
            quote: null,
            message: 'Der Titel hat einen Fehler',
            suggestion: null,
          },
        ])
      );

      await service.execute(run(), job());

      expect(chat.complete).toHaveBeenCalledTimes(2);
      expect(chat.complete).toHaveBeenNthCalledWith(1, 'claude', {
        system: [
          'Du bist der Redigier-Assistent.',
          '## Deine Perspektive: Rechtschreibung\n\nPrüfe die Rechtschreibung.',
          SUB_AGENT_ANSWER_INSTRUCTIONS,
        ].join('\n\n'),
        user: '<text>\nDer Text\n</text>',
        jsonSchema: expect.objectContaining({ type: 'object' }),
        signal: expect.any(AbortSignal),
      });
      expect(prismaMock.editorialSubAgentRun.update).toHaveBeenCalledWith({
        where: {
          id: 'sub-run-spelling',
          status: EditorialAgentRunStatus.RUNNING,
        },
        data: {
          status: EditorialAgentRunStatus.COMPLETED,
          finishedAt: NOW,
          summary: 'Sauberer Text.',
          model: 'claude-opus-5-5',
          findings: {
            createMany: {
              data: [
                {
                  position: 0,
                  severity: EditorialAgentFindingSeverity.WARNING,
                  relevance: 45,
                  blockIndex: 1,
                  quote: 'zurük',
                  message: 'Tippfehler',
                  suggestion: 'zurück',
                  replacement: 'zurück',
                },
                {
                  position: 1,
                  severity: EditorialAgentFindingSeverity.CRITICAL,
                  relevance: 90,
                  blockIndex: null,
                  quote: null,
                  message: 'Der Titel hat einen Fehler',
                  suggestion: null,
                  replacement: null,
                },
              ],
            },
          },
        },
      });
      expect(prismaMock.editorialAgentRun.updateMany).toHaveBeenCalledWith({
        where: { id: 'run-1', status: EditorialAgentRunStatus.RUNNING },
        data: {
          status: EditorialAgentRunStatus.COMPLETED,
          finishedAt: NOW,
          summary: 'Sauberer Text.',
        },
      });
    });

    describe('closing the review', () => {
      const finding = (overrides: Record<string, unknown>) => ({
        id: 'finding',
        severity: EditorialAgentFindingSeverity.WARNING,
        relevance: 60,
        quote: null,
        message: 'Etwas fällt auf.',
        ...overrides,
      });

      beforeEach(() => {
        prismaMock.editorialSubAgentRun.findMany.mockResolvedValue([
          subAgentRun({
            status: EditorialAgentRunStatus.COMPLETED,
            findings: [
              finding({ id: 'typo', quote: 'zurük', message: 'Tippfehler.' }),
              finding({ id: 'same', relevance: 20 }),
            ],
          }),
          subAgentRun({
            id: 'sub-run-facts',
            name: 'Faktencheck',
            status: EditorialAgentRunStatus.COMPLETED,
            findings: [finding({ id: 'source', message: 'Quelle fehlt.' })],
          }),
        ]);
      });

      it('writes the author a summary and weighs all findings against each other', async () => {
        chat.complete.mockResolvedValueOnce(answer([])).mockResolvedValueOnce({
          text: JSON.stringify({
            summary: 'Starker Einstieg. Belege die Zahl noch.',
            ratings: [
              { finding: 1, relevance: 35 },
              { finding: 2, relevance: 20 },
              { finding: 3, relevance: 95 },
            ],
          }),
          model: 'claude-opus-5-5',
        });

        await service.execute(run(), job());

        const [providerId, request] = chat.complete.mock.calls[1];

        expect(providerId).toBe('claude');
        expect(request.user).toContain('<text>\nDer Text\n</text>');
        expect(request.user).toContain(
          '[1 | Rechtschreibung | warning] «zurük»: Tippfehler.'
        );
        expect(request.user).toContain(
          '[3 | Faktencheck | warning] Quelle fehlt.'
        );
        expect(prismaMock.editorialAgentFinding.update.mock.calls).toEqual([
          [{ where: { id: 'typo' }, data: { relevance: 35 } }],
          [{ where: { id: 'source' }, data: { relevance: 95 } }],
        ]);
        expect(prismaMock.editorialAgentRun.updateMany).toHaveBeenCalledWith({
          where: { id: 'run-1', status: EditorialAgentRunStatus.RUNNING },
          data: {
            status: EditorialAgentRunStatus.COMPLETED,
            finishedAt: NOW,
            summary: 'Starker Einstieg. Belege die Zahl noch.',
          },
        });
      });

      it('keeps the review and the ratings of the sub-agents when closing fails', async () => {
        chat.complete
          .mockResolvedValueOnce(answer([]))
          .mockRejectedValueOnce(new Error('We.Assist answered 502'));

        await service.execute(run(), job());

        expect(prismaMock.editorialAgentFinding.update).not.toHaveBeenCalled();
        expect(prismaMock.editorialAgentRun.updateMany).toHaveBeenCalledWith({
          where: { id: 'run-1', status: EditorialAgentRunStatus.RUNNING },
          data: {
            status: EditorialAgentRunStatus.COMPLETED,
            finishedAt: NOW,
            summary: null,
          },
        });
      });

      it('is left out when no sub-agent answered', async () => {
        chat.complete.mockRejectedValue(new Error('no'));

        await service.execute(run(), job());

        expect(chat.complete).toHaveBeenCalledTimes(1);
        expect(prismaMock.editorialSubAgentRun.findMany).not.toHaveBeenCalled();
      });
    });

    it('sends the rules of the newsroom along with every sub-agent', async () => {
      await service.execute(
        run(),
        job({
          agent: {
            prompt: 'Du bist der Redigier-Assistent.',
            rules: ['«Bund/BZ» nicht beanstanden.'],
          },
        })
      );

      expect(chat.complete.mock.calls[0][1].system).toContain(
        '## Regeln der Redaktion'
      );
      expect(chat.complete.mock.calls[0][1].system).toContain(
        '- «Bund/BZ» nicht beanstanden.'
      );
    });

    it('keeps the answers of the other sub-agents when one fails', async () => {
      chat.complete
        .mockRejectedValueOnce(
          new Error('Claude is rate limited, try again later.')
        )
        .mockResolvedValueOnce(answer([]))
        .mockResolvedValueOnce(answer([]));

      await service.execute(
        run([
          subAgentRun(),
          subAgentRun({
            id: 'sub-run-facts',
            subAgentId: 'sub-facts',
            position: 1,
          }),
        ]),
        job({
          subAgents: [
            subAgent(),
            subAgent({ id: 'sub-facts', name: 'Faktencheck' }),
          ],
        })
      );

      expect(prismaMock.editorialSubAgentRun.updateMany).toHaveBeenCalledWith({
        where: {
          id: 'sub-run-spelling',
          status: EditorialAgentRunStatus.RUNNING,
        },
        data: {
          status: EditorialAgentRunStatus.FAILED,
          finishedAt: NOW,
          error: 'Claude is rate limited, try again later.',
        },
      });
      expect(prismaMock.editorialSubAgentRun.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            id: 'sub-run-facts',
            status: EditorialAgentRunStatus.RUNNING,
          },
          data: expect.objectContaining({
            status: EditorialAgentRunStatus.COMPLETED,
          }),
        })
      );
      expect(prismaMock.editorialAgentRun.updateMany).toHaveBeenCalledWith({
        where: { id: 'run-1', status: EditorialAgentRunStatus.RUNNING },
        data: {
          status: EditorialAgentRunStatus.COMPLETED,
          finishedAt: NOW,
          summary: 'Sauberer Text.',
        },
      });
    });

    it('fails the sub-agent whose answer cannot be read, and the run when none succeeded', async () => {
      chat.complete.mockResolvedValue({ text: 'Gerne!', model: 'gpt' });

      await service.execute(run(), job());

      expect(prismaMock.editorialSubAgentRun.updateMany).toHaveBeenCalledWith({
        where: {
          id: 'sub-run-spelling',
          status: EditorialAgentRunStatus.RUNNING,
        },
        data: {
          status: EditorialAgentRunStatus.FAILED,
          finishedAt: NOW,
          error: 'The model did not answer with the expected JSON.',
        },
      });
      expect(prismaMock.editorialAgentRun.updateMany).toHaveBeenCalledWith({
        where: { id: 'run-1', status: EditorialAgentRunStatus.RUNNING },
        data: {
          status: EditorialAgentRunStatus.FAILED,
          finishedAt: NOW,
          summary: null,
        },
      });
    });

    it('ends the open requests when it cannot go on', async () => {
      chat.complete
        .mockRejectedValueOnce(new Error('refused'))
        .mockImplementationOnce(() => new Promise(() => undefined));
      prismaMock.editorialSubAgentRun.updateMany.mockRejectedValue(
        new Error('The database is gone')
      );

      await expect(
        service.execute(
          run([
            subAgentRun(),
            subAgentRun({ id: 'sub-run-facts', subAgentId: 'sub-facts' }),
          ]),
          job({ subAgents: [subAgent(), subAgent({ id: 'sub-facts' })] })
        )
      ).rejects.toThrow('The database is gone');

      expect(chat.complete).toHaveBeenCalledTimes(2);
      expect(chat.complete.mock.calls[1][1].signal.aborted).toBe(true);
    });

    it('fails an entry whose sub-agent is gone', async () => {
      await service.execute(run(), job({ subAgents: [] }));

      expect(chat.complete).not.toHaveBeenCalled();
      expect(prismaMock.editorialSubAgentRun.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            status: EditorialAgentRunStatus.FAILED,
          }),
        })
      );
    });
  });

  describe('stop', () => {
    const job = {
      articleId: 'article-1',
      providerId: 'claude',
      agent: { prompt: 'Du bist der Redigier-Assistent.', rules: [] },
      subAgents: [subAgent()],
      reviewText: 'Der Text',
      blockIndexes: [1],
    };
    const stopped = { ...run(), status: EditorialAgentRunStatus.STOPPED };
    const untilAborted = (_provider: string, { signal }: AiChatRequest) =>
      new Promise((_resolve, reject) => {
        signal?.addEventListener('abort', () => reject(signal.reason));
      });

    beforeEach(() => {
      prismaMock.editorialAgentRun.findUnique.mockResolvedValue(stopped);
    });

    it('stops what is still running and leaves finished assistants alone', async () => {
      await expect(service.stop('run-1')).resolves.toBe(stopped);

      const data = { status: EditorialAgentRunStatus.STOPPED, finishedAt: NOW };

      expect(prismaMock.editorialAgentRun.updateMany).toHaveBeenCalledWith({
        where: { id: 'run-1', status: EditorialAgentRunStatus.RUNNING },
        data,
      });
      expect(prismaMock.editorialSubAgentRun.updateMany).toHaveBeenCalledWith({
        where: { runId: 'run-1', status: EditorialAgentRunStatus.RUNNING },
        data,
      });
    });

    it('ends the open requests to the AI and asks nothing more', async () => {
      chat.complete.mockImplementation(untilAborted);

      const review = service.execute(run(), job);
      await service.stop('run-1');
      await review;

      expect(chat.complete).toHaveBeenCalledTimes(1);
      expect(chat.complete.mock.calls[0][1].signal.aborted).toBe(true);
    });

    it('does not call an assistant that was stopped a failure', async () => {
      chat.complete.mockImplementation(untilAborted);

      const review = service.execute(run(), job);
      await service.stop('run-1');
      await review;

      for (const { updateMany } of [
        prismaMock.editorialAgentRun,
        prismaMock.editorialSubAgentRun,
      ]) {
        expect(updateMany).not.toHaveBeenCalledWith(
          expect.objectContaining({
            data: expect.objectContaining({
              status: EditorialAgentRunStatus.FAILED,
            }),
          })
        );
      }
    });

    it('writes no closing feedback when another server was told to stop', async () => {
      await service.execute(run(), job);

      expect(chat.complete).toHaveBeenCalledTimes(1);
    });

    it('leaves other reviews running', async () => {
      chat.complete.mockImplementation(untilAborted);

      const review = service.execute(run(), job);
      await service.stop('run-2');

      expect(chat.complete.mock.calls[0][1].signal.aborted).toBe(false);

      await service.stop('run-1');
      await review;
    });

    it('refuses a review it cannot find', async () => {
      prismaMock.editorialAgentRun.findUnique.mockResolvedValue(null);

      await expect(service.stop('nope')).rejects.toThrow(NotFoundException);
    });
  });

  describe('reading', () => {
    it('finds a run with its results', async () => {
      prismaMock.editorialAgentRun.findUnique.mockResolvedValue(run());

      await expect(service.findRun('run-1')).resolves.toEqual(run());
      expect(prismaMock.editorialAgentRun.findUnique).toHaveBeenCalledWith({
        where: { id: 'run-1' },
        include: withResults,
      });
      expect(prismaMock.editorialAgentRun.updateMany).toHaveBeenCalled();
    });

    it('finds the latest run of an article', async () => {
      prismaMock.editorialAgentRun.findFirst.mockResolvedValue(run());

      await expect(service.latestRun('article-1')).resolves.toEqual(run());
      expect(prismaMock.editorialAgentRun.findFirst).toHaveBeenCalledWith({
        where: { articleId: 'article-1' },
        orderBy: { createdAt: 'desc' },
        include: withResults,
      });
    });

    it('finds the latest run of each of many articles at once', async () => {
      prismaMock.editorialAgentRun.findMany
        .mockResolvedValueOnce([{ id: 'run-1' }])
        .mockResolvedValueOnce([run()]);

      await expect(
        service.latestRuns(['article-1', 'article-2'])
      ).resolves.toEqual([run()]);
      expect(prismaMock.editorialAgentRun.findMany.mock.calls).toEqual([
        [
          {
            where: { articleId: { in: ['article-1', 'article-2'] } },
            distinct: ['articleId'],
            orderBy: [{ articleId: 'asc' }, { createdAt: 'desc' }],
            select: { id: true },
          },
        ],
        [{ where: { id: { in: ['run-1'] } }, include: withResults }],
      ]);
      expect(prismaMock.editorialAgentRun.updateMany).toHaveBeenCalled();
    });

    it('refuses more articles than a list shows', async () => {
      await expect(
        service.latestRuns(
          Array.from({ length: MAX_ARTICLES_AT_ONCE + 1 }, (_, id) => `${id}`)
        )
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('resolveFinding', () => {
    beforeEach(() => {
      prismaMock.editorialAgentFinding.findUnique.mockResolvedValue({
        id: 'finding-1',
      });
      prismaMock.editorialAgentFinding.update.mockImplementation(({ data }) =>
        Promise.resolve({ id: 'finding-1', ...data })
      );
    });

    it('ticks a finding off', async () => {
      await expect(
        service.resolveFinding('finding-1', true)
      ).resolves.toMatchObject({ resolvedAt: NOW });
      expect(prismaMock.editorialAgentFinding.update).toHaveBeenCalledWith({
        where: { id: 'finding-1' },
        data: { resolvedAt: NOW },
      });
    });

    it('opens it again', async () => {
      await expect(
        service.resolveFinding('finding-1', false)
      ).resolves.toMatchObject({ resolvedAt: null });
    });

    it('refuses a finding it cannot find', async () => {
      prismaMock.editorialAgentFinding.findUnique.mockResolvedValue(null);

      await expect(service.resolveFinding('gone', true)).rejects.toThrow(
        NotFoundException
      );
      expect(prismaMock.editorialAgentFinding.update).not.toHaveBeenCalled();
    });
  });

  describe('placement', () => {
    const reviewed = revision();
    const typo = { id: 'finding-1', quote: 'Wolf ist zurük' };
    const later = (overrides: Record<string, unknown> = {}) =>
      prismaMock.articleRevision.findFirst.mockResolvedValue(
        revision({ id: 'revision-2', ...overrides })
      );

    beforeEach(() => {
      prismaMock.editorialAgentRun.findUnique.mockResolvedValue({
        ...run([subAgentRun({ findings: [typo] })]),
        articleRevision: reviewed,
      });
    });

    it('says where the reviewed blocks are in another version of the article', async () => {
      later({ blocks: [...reviewed.blocks].reverse() });

      await expect(service.placement('run-1', 'revision-2')).resolves.toEqual({
        runId: 'run-1',
        positions: [1, 0],
        changedFindingIds: [],
        newTextShare: 0,
      });
      expect(prismaMock.articleRevision.findFirst).toHaveBeenCalledWith({
        where: { id: 'revision-2', articleId: 'article-1' },
      });
    });

    it('names the findings whose passage was changed and how much is new', async () => {
      later({ blocks: [reviewed.blocks[0]] });

      await expect(
        service.placement('run-1', 'revision-2')
      ).resolves.toMatchObject({
        positions: [0, null],
        changedFindingIds: ['finding-1'],
        newTextShare: 0,
      });
    });

    it('places nothing when the reviewed version is gone', async () => {
      prismaMock.editorialAgentRun.findUnique.mockResolvedValue({
        ...run(),
        articleRevision: null,
      });
      later();

      await expect(service.placement('run-1', 'revision-2')).resolves.toEqual({
        runId: 'run-1',
        positions: [],
        changedFindingIds: [],
        newTextShare: 100,
      });
    });

    it('refuses an unknown review and a version of another article', async () => {
      await expect(service.placement('run-1', 'other')).rejects.toThrow(
        NotFoundException
      );

      prismaMock.editorialAgentRun.findUnique.mockResolvedValue(null);

      await expect(service.placement('nope', 'revision-2')).rejects.toThrow(
        NotFoundException
      );
    });
  });

  describe('draftRule', () => {
    const finding = {
      id: 'finding-1',
      message: '«Bund/BZ» setzt Vorwissen voraus.',
      quote: 'Bund/BZ',
      suggestion: null,
      subAgentRun: { name: 'Verständlichkeit' },
    };

    beforeEach(() => {
      agents.getAgent.mockResolvedValue({
        ...agent(),
        rules: [
          { text: 'Gilt', active: true },
          { text: 'Aus', active: false },
        ],
      });
      prismaMock.editorialAgentFinding.findUnique.mockResolvedValue(finding);
      chat.complete.mockResolvedValue({
        text: '{"rule":"«Bund» und «BZ» müssen nicht erklärt werden."}',
        model: 'claude-opus-5-5',
      });
    });

    it('lets the AI put a finding into a rule and stores nothing', async () => {
      await expect(service.draftRule('finding-1')).resolves.toBe(
        '«Bund» und «BZ» müssen nicht erklärt werden.'
      );

      const [providerId, request] = chat.complete.mock.calls[0];
      expect(providerId).toBe('claude');
      expect(request.user).toContain('Assistant: Verständlichkeit');
      expect(request.user).toContain('- Gilt\n');
      expect(request.user).not.toContain('Aus');
      expect(prismaMock.editorialAgentFinding.update).not.toHaveBeenCalled();
    });

    it('does not ask the AI about a finding that is gone', async () => {
      prismaMock.editorialAgentFinding.findUnique.mockResolvedValue(null);

      await expect(service.draftRule('gone')).rejects.toThrow(
        NotFoundException
      );
      expect(chat.complete).not.toHaveBeenCalled();
    });
  });

  describe('draftChange', () => {
    const finding = {
      id: 'finding-1',
      severity: EditorialAgentFindingSeverity.WARNING,
      blockIndex: 0,
      quote: 'Der Wolf ist zurük.',
      message: 'Zu knapp.',
      suggestion: 'Den Ort nennen.',
    };
    const edits = [
      {
        block: 0,
        original: 'Der Wolf ist zurük.',
        replacement: 'Der Wolf ist im Calancatal zurück.',
      },
    ];

    beforeEach(() => {
      prismaMock.editorialAgentFinding.findUnique.mockResolvedValue(finding);
      chat.complete.mockResolvedValue({
        text: JSON.stringify({ edits, note: null }),
        model: 'claude-opus-5-5',
      });
    });

    it('lets the chosen AI turn the suggestion into edits and stores nothing', async () => {
      agents.getAgent.mockResolvedValue({
        ...agent(),
        rules: [
          { text: 'Kein Eszett.', active: true },
          { text: 'Alte Regel.', active: false },
        ],
      });

      await expect(
        service.draftChange('finding-1', ['Der Wolf ist zurük.'], 0)
      ).resolves.toEqual({ edits, note: null });

      expect(chat.resolveProvider).toHaveBeenCalledWith('claude');

      const [providerId, request] = chat.complete.mock.calls[0];

      expect(providerId).toBe('claude');
      expect(request.system).toContain('Kein Eszett.');
      expect(request.system).not.toContain('Alte Regel.');
      expect(request.user).toContain('Den Ort nennen.');
      expect(request.user).toContain('Place: block 0');
      expect(prismaMock.editorialAgentFinding.update).not.toHaveBeenCalled();
    });

    it('refuses an unknown finding', async () => {
      prismaMock.editorialAgentFinding.findUnique.mockResolvedValue(null);

      await expect(service.draftChange('nope', ['Text'])).rejects.toThrow(
        NotFoundException
      );
      expect(chat.complete).not.toHaveBeenCalled();
    });

    it('refuses a finding without a suggestion, an empty text and one that is far too long', async () => {
      await expect(service.draftChange('finding-1', [' '])).rejects.toThrow(
        BadRequestException
      );
      await expect(
        service.draftChange('finding-1', [
          'x'.repeat(MAX_CHANGE_TEXT_LENGTH + 1),
        ])
      ).rejects.toThrow(BadRequestException);

      prismaMock.editorialAgentFinding.findUnique.mockResolvedValue({
        ...finding,
        suggestion: null,
      });

      await expect(service.draftChange('finding-1', ['Text'])).rejects.toThrow(
        BadRequestException
      );
      expect(chat.complete).not.toHaveBeenCalled();
    });
  });
});
