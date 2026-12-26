import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  EditorialAgentFindingSeverity,
  EditorialAgentRunStatus,
  PrismaClient,
} from '@prisma/client';
import { Mock } from 'vitest';

import { AiChatService } from '../chat/ai-chat.service';
import { EditorialAgentService } from './editorial-agent.service';
import {
  EditorialAgentRunService,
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
  usePreviousPublications: false,
  ...overrides,
});

const agent = (subAgents = [subAgent()]) => ({
  id: 'agent-1',
  key: 'default',
  name: 'Redigier-Agent',
  prompt: 'Du bist der Redigier-Agent.',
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
    articleRevisionPublished: { findMany: Mock };
    editorialAgentRun: {
      findFirst: Mock;
      findUnique: Mock;
      create: Mock;
      update: Mock;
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
      articleRevisionPublished: { findMany: vi.fn().mockResolvedValue([]) },
      editorialAgentRun: {
        findFirst: vi.fn().mockResolvedValue(null),
        findUnique: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockResolvedValue(run()),
        update: vi.fn().mockResolvedValue({}),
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
          authorIds: ['author-1'],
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
            prompt: 'Du bist der Redigier-Agent.',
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
        'No sub-agent of the editorial agent is active.'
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

      expect(prismaMock.editorialAgentRun.update).toHaveBeenCalledWith({
        where: { id: 'run-1' },
        data: { status: EditorialAgentRunStatus.FAILED, finishedAt: NOW },
      });
    });
  });

  describe('execute', () => {
    const job = (overrides: Record<string, unknown> = {}) => ({
      articleId: 'article-1',
      providerId: 'claude',
      agent: { prompt: 'Du bist der Redigier-Agent.' },
      subAgents: [subAgent()],
      reviewText: 'Der Text',
      blockIndexes: [1],
      authorIds: ['author-1'],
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
          'Du bist der Redigier-Agent.',
          '## Deine Perspektive: Rechtschreibung\n\nPrüfe die Rechtschreibung.',
          SUB_AGENT_ANSWER_INSTRUCTIONS,
        ].join('\n\n'),
        user: '<text>\nDer Text\n</text>',
        jsonSchema: expect.objectContaining({ type: 'object' }),
      });
      expect(prismaMock.editorialSubAgentRun.update).toHaveBeenCalledWith({
        where: { id: 'sub-run-spelling' },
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
      expect(prismaMock.editorialAgentRun.update).toHaveBeenCalledWith({
        where: { id: 'run-1' },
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
        expect(prismaMock.editorialAgentRun.update).toHaveBeenCalledWith({
          where: { id: 'run-1' },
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
        expect(prismaMock.editorialAgentRun.update).toHaveBeenCalledWith({
          where: { id: 'run-1' },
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
            prompt: 'Du bist der Redigier-Agent.',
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

      expect(prismaMock.editorialSubAgentRun.update).toHaveBeenCalledWith({
        where: { id: 'sub-run-spelling' },
        data: {
          status: EditorialAgentRunStatus.FAILED,
          finishedAt: NOW,
          error: 'Claude is rate limited, try again later.',
        },
      });
      expect(prismaMock.editorialSubAgentRun.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'sub-run-facts' },
          data: expect.objectContaining({
            status: EditorialAgentRunStatus.COMPLETED,
          }),
        })
      );
      expect(prismaMock.editorialAgentRun.update).toHaveBeenCalledWith({
        where: { id: 'run-1' },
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

      expect(prismaMock.editorialSubAgentRun.update).toHaveBeenCalledWith({
        where: { id: 'sub-run-spelling' },
        data: {
          status: EditorialAgentRunStatus.FAILED,
          finishedAt: NOW,
          error: 'The model did not answer with the expected JSON.',
        },
      });
      expect(prismaMock.editorialAgentRun.update).toHaveBeenCalledWith({
        where: { id: 'run-1' },
        data: {
          status: EditorialAgentRunStatus.FAILED,
          finishedAt: NOW,
          summary: null,
        },
      });
    });

    it('fails an entry whose sub-agent is gone', async () => {
      await service.execute(run(), job({ subAgents: [] }));

      expect(chat.complete).not.toHaveBeenCalled();
      expect(prismaMock.editorialSubAgentRun.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            status: EditorialAgentRunStatus.FAILED,
          }),
        })
      );
    });

    describe('previous publications', () => {
      const styleJob = () =>
        job({
          subAgents: [subAgent({ usePreviousPublications: true })],
        });
      const published = {
        articleRevision: revision({
          id: 'revision-old',
          title: 'Der Luchs',
          publishedAt: new Date('2026-03-04T10:00:00Z'),
        }),
      };

      it('are not loaded for a sub-agent that does not compare', async () => {
        await service.execute(run(), job());

        expect(
          prismaMock.articleRevisionPublished.findMany
        ).not.toHaveBeenCalled();
      });

      it('come from the same authors and leave out the article itself', async () => {
        prismaMock.articleRevisionPublished.findMany.mockResolvedValue([
          published,
        ]);

        await service.execute(run(), styleJob());

        expect(
          prismaMock.articleRevisionPublished.findMany
        ).toHaveBeenCalledTimes(1);
        expect(
          prismaMock.articleRevisionPublished.findMany
        ).toHaveBeenCalledWith({
          where: {
            articleId: { not: 'article-1' },
            articleRevision: {
              authors: { some: { authorId: { in: ['author-1'] } } },
            },
          },
          orderBy: { articleRevision: { publishedAt: 'desc' } },
          take: 3,
          include: { articleRevision: true },
        });
        expect(chat.complete.mock.calls[0][1].user).toBe(
          [
            '<text>\nDer Text\n</text>',
            [
              '<referenz>',
              'Frühere Publikationen derselben Autor:innen, nur zum Vergleich von Stil und Tonalität:',
              '',
              '--- «Der Luchs» (4.3.2026) ---',
              'Der Luchs',
              '',
              'Im Calancatal wurde ein Rudel gesichtet.',
              '',
              'Der Wolf ist zurük.',
              '</referenz>',
            ].join('\n'),
          ].join('\n\n')
        );
      });

      it('fall back to the newest texts of the medium', async () => {
        prismaMock.articleRevisionPublished.findMany
          .mockResolvedValueOnce([])
          .mockResolvedValueOnce([published]);

        await service.execute(run(), styleJob());

        expect(
          prismaMock.articleRevisionPublished.findMany
        ).toHaveBeenLastCalledWith(
          expect.objectContaining({
            where: { articleId: { not: 'article-1' } },
          })
        );
        expect(chat.complete.mock.calls[0][1].user).toContain(
          'Frühere Publikationen des Mediums'
        );
      });

      it('are asked for by the medium right away when the article has no author', async () => {
        await service.execute(run(), { ...styleJob(), authorIds: [] });

        expect(
          prismaMock.articleRevisionPublished.findMany
        ).toHaveBeenCalledTimes(1);
        expect(chat.complete.mock.calls[0][1].user).toBe(
          '<text>\nDer Text\n</text>'
        );
      });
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
