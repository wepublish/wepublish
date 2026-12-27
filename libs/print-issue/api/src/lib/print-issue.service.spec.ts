import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, type PrismaClient } from '@prisma/client';
import { emptyRow } from './csv/row';
import { toCsv } from './csv/writer';
import type { ExportResult } from './export/run';
import type { PrintIssueExportService } from './print-issue-export.service';
import { DEFAULT_OPTIONS, PrintIssueService } from './print-issue.service';
import { dbDateToYmd } from './rules/dates';

const NOW = new Date('2026-12-20T10:00:00.000Z');
const computedAt = new Date('2026-12-20T09:00:00.000Z');

const options = (overrides: Record<string, unknown> = {}) => ({
  memberPlanIds: null,
  includeBexio: true,
  bexioKindIds: null,
  includeOpen: true,
  includeUpcoming: false,
  ...overrides,
});

/** Who did it: a signed-in user, or an API key on behalf of its creator. */
const by = (userId: string, apiTokenId: string | null = null) => ({
  userId,
  apiTokenId,
});

const delivery = (overrides: Record<string, unknown> = {}) => ({
  id: 'del-0',
  createdAt: new Date('2026-12-19T10:00:00.000Z'),
  issueId: 'issue-1',
  batch: 0,
  createdByUserId: 'editor-1',
  createdByApiTokenId: null,
  createdBy: { id: 'editor-1', name: 'Muster', firstName: 'Maria' },
  options: options(),
  rowCount: 2,
  copyCount: 2,
  summary: { rows: 2, copies: 2 },
  filename: 'druckliste-1.27-2027-01-15.csv',
  deliveredAt: null,
  deliveredByUserId: null,
  deliveredByApiTokenId: null,
  deliveredBy: null,
  ...overrides,
});

const issue = (overrides: Record<string, unknown> = {}) => ({
  id: 'issue-1',
  createdAt: new Date('2026-12-01T00:00:00.000Z'),
  modifiedAt: new Date('2026-12-01T00:00:00.000Z'),
  number: 1,
  numberTo: null,
  year: 2027,
  countsAs: 1,
  title: null,
  issueDate: new Date('2027-01-15T00:00:00.000Z'),
  status: 'open',
  note: null,
  options: options(),
  closedAt: null,
  closedByUserId: null,
  closedByApiTokenId: null,
  closedBy: null,
  pendingRun: null,
  pendingRunAt: null,
  pendingRunByUserId: null,
  pendingRunByApiTokenId: null,
  pendingRunBy: null,
  deliveries: [] as unknown[],
  ...overrides,
});

const input = (overrides: Record<string, unknown> = {}) => ({
  number: 1,
  year: 2027,
  issueDate: '2027-01-15',
  note: null,
  options: options(),
  historic: false,
  ...overrides,
});

const row = (name: string) => ({
  ...emptyRow(),
  quelle: 'wepublish' as const,
  name,
});

const exportResult = (names: string[] = ['Alpha', 'Beta']): ExportResult => {
  const rows = names.map(name => row(name));

  return {
    rows,
    recipients: rows.map((snapshot, i) => ({
      source: 'wepublish',
      reason: 'paid',
      copies: 1,
      userId: `u${i}`,
      subscriptionId: `s${i}`,
      periodId: `p${i}`,
      bexioInvoiceId: null,
      bexioContactId: null,
      bexioPeriodFrom: null,
      bexioPeriodTo: null,
      snapshot,
    })),
    summary: { rows: rows.length, copies: rows.length, warnings: [] } as never,
    filename: 'druckliste-1.27-2027-01-15.csv',
    csv: toCsv(rows),
  };
};

const storedRun = (
  result: ExportResult,
  extra: Record<string, unknown> = {}
): Record<string, unknown> => ({
  mode: 'export',
  deliveryId: null,
  batch: 0,
  options: options(),
  recipients: result.recipients,
  summary: result.summary,
  filename: result.filename,
  ...extra,
});

const makePrisma = () => {
  const prisma = {
    printIssue: {
      findMany: vi.fn(async () => [issue()]),
      findUnique: vi.fn(async () => issue()),
      // an issue whose numbers overlap the input's
      findFirst: vi.fn(async () => null),
      create: vi.fn(async ({ data }: any) => issue(data)),
      update: vi.fn(async ({ data }: any) => issue(data)),
      updateMany: vi.fn(async () => ({ count: 1 })),
      delete: vi.fn(async () => issue()),
    },
    printIssueDelivery: {
      findUnique: vi.fn(async () => null),
      create: vi.fn(async ({ data }: any) =>
        delivery({ ...data, id: 'del-new' })
      ),
      update: vi.fn(async ({ data }: any) => delivery(data)),
      updateMany: vi.fn(async () => ({ count: 1 })),
      delete: vi.fn(async () => delivery()),
    },
    printIssueRecipient: {
      findMany: vi.fn(async () => []),
      createMany: vi.fn(async () => ({ count: 0 })),
      deleteMany: vi.fn(async () => ({ count: 0 })),
    },
    setting: { findUnique: vi.fn(async () => null) },
    // the subscriptions that start with an issue («Abo-Start»)
    subscription: {
      count: vi.fn(async () => 0),
      // the ones still stored with a day, waiting for an issue on or after it
      findMany: vi.fn(async (): Promise<any[]> => []),
      updateMany: vi.fn(async () => ({ count: 0 })),
    },
    $executeRaw: vi.fn(async () => 0),
    $transaction: vi.fn(async (run: (tx: unknown) => unknown) => run(prisma)),
  };

  return prisma;
};

const makeService = (prisma = makePrisma()) => {
  const exporter = { compute: vi.fn(async () => exportResult()) };
  const service = new PrintIssueService(
    prisma as unknown as PrismaClient,
    exporter as unknown as PrintIssueExportService
  );

  return { service, prisma, exporter };
};

const INCLUDE = {
  closedBy: { select: { id: true, name: true, firstName: true } },
  closedByApiToken: { select: { id: true, name: true } },
  deliveries: {
    orderBy: { batch: 'asc' },
    include: {
      createdBy: { select: { id: true, name: true, firstName: true } },
      createdByApiToken: { select: { id: true, name: true } },
      deliveredBy: { select: { id: true, name: true, firstName: true } },
      deliveredByApiToken: { select: { id: true, name: true } },
    },
  },
};

describe('PrintIssueService', () => {
  beforeAll(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });
  afterAll(() => vi.useRealTimers());

  describe('issues', () => {
    it('lists the newest issue first, with its deliveries but without the stored run', async () => {
      const { service, prisma } = makeService();

      await service.list();

      expect(prisma.printIssue.findMany).toHaveBeenCalledWith({
        orderBy: [{ issueDate: 'desc' }, { number: 'desc' }],
        include: INCLUDE,
        omit: { pendingRun: true },
      });
    });

    it('tells a missing issue apart', async () => {
      const { service, prisma } = makeService();
      prisma.printIssue.findUnique.mockResolvedValue(null as never);

      await expect(service.findById('nope')).rejects.toBeInstanceOf(
        NotFoundException
      );
    });

    it('creates an open issue with the ship day as a calendar date and the given options', async () => {
      const { service, prisma } = makeService();

      await service.create(
        input({ note: 'Januar', options: options({ includeUpcoming: true }) })
      );

      expect(prisma.printIssue.create).toHaveBeenCalledWith({
        data: {
          number: 1,
          numberTo: null,
          year: 2027,
          countsAs: 1,
          title: null,
          issueDate: new Date('2027-01-15T00:00:00.000Z'),
          status: 'open',
          note: 'Januar',
          options: options({ includeUpcoming: true }),
        },
        include: INCLUDE,
      });
    });

    it("starts a new issue from the medium's default options when none are given", async () => {
      const { service, prisma } = makeService();
      prisma.setting.findUnique.mockResolvedValue({
        value: { memberPlanIds: ['plan-a'], includeBexio: false },
      } as never);

      await service.create(input({ options: undefined }));

      expect(prisma.setting.findUnique).toHaveBeenCalledWith({
        where: { name: 'printExportDefaults' },
      });
      expect(prisma.printIssue.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            options: {
              ...DEFAULT_OPTIONS,
              memberPlanIds: ['plan-a'],
              includeBexio: false,
            },
          }),
        })
      );
    });

    it('stores the image of a new issue', async () => {
      const { service, prisma } = makeService();

      await service.create(input({ imageId: 'img-1' }));

      expect(prisma.printIssue.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ imageId: 'img-1' }),
        })
      );
    });

    it('creates an issue shipped before tracking as historic', async () => {
      const { service, prisma } = makeService();

      await service.create(
        input({
          number: 6,
          year: 2026,
          issueDate: '2026-10-14',
          historic: true,
        })
      );

      expect(prisma.printIssue.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ status: 'historic' }),
        })
      );
    });

    it('refuses nonsense', async () => {
      const { service } = makeService();

      for (const bad of [
        { number: 0 },
        { year: 1999 },
        { issueDate: '2027-02-30' },
        { issueDate: '15.01.2027' },
        { options: options({ memberPlanIds: 'all' }) },
        // a double issue ends after it starts
        { number: 3, numberTo: 3 },
        { number: 3, numberTo: 2 },
        // it counts as 1 up to the numbers it covers
        { number: 3, numberTo: 4, countsAs: 0 },
        { number: 3, numberTo: 4, countsAs: 3 },
        { countsAs: 2 },
        { countsAs: 1.5 },
      ]) {
        await expect(service.create(input(bad))).rejects.toBeInstanceOf(
          BadRequestException
        );
      }
    });

    it('creates a double issue counting as the numbers it covers, with its topic', async () => {
      const { service, prisma } = makeService();

      await service.create(
        input({ number: 3, numberTo: 4, title: '  Wem gehört die Stadt?  ' })
      );

      expect(prisma.printIssue.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            number: 3,
            numberTo: 4,
            countsAs: 2,
            title: 'Wem gehört die Stadt?',
          }),
        })
      );
    });

    it('lets a double issue count as one, and stores an empty topic as none', async () => {
      const { service, prisma } = makeService();

      await service.create(
        input({ number: 3, numberTo: 4, countsAs: 1, title: '   ' })
      );

      expect(prisma.printIssue.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ countsAs: 1, title: null }),
        })
      );
    });

    it('refuses an issue whose numbers overlap another issue of the year', async () => {
      const { service, prisma } = makeService();
      prisma.printIssue.findFirst.mockResolvedValue(
        issue({ id: 'issue-4', number: 4 }) as never
      );

      await expect(
        service.create(input({ number: 3, numberTo: 4 }))
      ).rejects.toThrow(new ConflictException('3/4.27 overlaps issue 4.27.'));
      expect(prisma.printIssue.findFirst).toHaveBeenCalledWith({
        where: {
          year: 2027,
          number: { lte: 4 },
          OR: [
            { numberTo: null, number: { gte: 3 } },
            { numberTo: { gte: 3 } },
          ],
        },
        select: { number: true, numberTo: true, year: true },
      });
      expect(prisma.printIssue.create).not.toHaveBeenCalled();
    });

    it('leaves the edited issue itself out of the overlap check', async () => {
      const { service, prisma } = makeService();

      await service.update('issue-1', input({ number: 1, numberTo: 2 }));

      expect(prisma.printIssue.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ id: { not: 'issue-1' } }),
        })
      );
      expect(prisma.printIssue.update).toHaveBeenCalled();
    });

    it('reports a second issue with the same number as a conflict', async () => {
      const { service, prisma } = makeService();
      prisma.printIssue.create.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('unique', {
          code: 'P2002',
          clientVersion: 'test',
        })
      );

      await expect(service.create(input())).rejects.toBeInstanceOf(
        ConflictException
      );
    });

    it('updates an open issue and never its status', async () => {
      const { service, prisma } = makeService();

      await service.update('issue-1', input({ note: 'x', historic: true }));

      expect(prisma.printIssue.update).toHaveBeenCalledWith({
        where: { id: 'issue-1' },
        data: expect.objectContaining({ note: 'x', status: 'open' }),
        include: INCLUDE,
      });
    });

    it('changes or removes the image only when the input names it', async () => {
      const { service, prisma } = makeService();

      await service.update('issue-1', input({ imageId: 'img-2' }));
      expect(prisma.printIssue.update).toHaveBeenLastCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ imageId: 'img-2' }),
        })
      );

      await service.update('issue-1', input({ imageId: null }));
      expect(prisma.printIssue.update).toHaveBeenLastCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ imageId: null }),
        })
      );

      // e.g. saving the options on the Druckliste view: the image stays
      await service.update('issue-1', input());
      expect(
        prisma.printIssue.update.mock.calls.at(-1)?.[0].data
      ).not.toHaveProperty('imageId');
    });

    it('keeps the last number, what it counts as, the topic and the note of an update that leaves them out', async () => {
      const { service, prisma } = makeService();
      prisma.printIssue.findUnique.mockResolvedValue(
        issue({
          number: 3,
          numberTo: 5,
          countsAs: 2,
          title: 'Stadt',
          note: 'Beilage',
        }) as never
      );

      await service.update('issue-1', {
        number: 3,
        year: 2027,
        issueDate: '2027-01-15',
        historic: false,
        options: options({ includeOpen: false }),
      });

      expect(prisma.printIssue.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            number: 3,
            numberTo: 5,
            countsAs: 2,
            title: 'Stadt',
            note: 'Beilage',
            options: options({ includeOpen: false }),
          }),
        })
      );
    });

    it('clears the topic and the note an update sets to null', async () => {
      const { service, prisma } = makeService();
      prisma.printIssue.findUnique.mockResolvedValue(
        issue({ title: 'Stadt', note: 'Beilage' }) as never
      );

      await service.update('issue-1', input({ title: null, note: null }));

      expect(prisma.printIssue.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ title: null, note: null }),
        })
      );
    });

    it('makes a double issue a single one when an update sets the last number to null', async () => {
      const { service, prisma } = makeService();
      prisma.printIssue.findUnique.mockResolvedValue(
        issue({ number: 3, numberTo: 4, countsAs: 2, title: 'Stadt' }) as never
      );

      await service.update('issue-1', input({ number: 3, numberTo: null }));

      expect(prisma.printIssue.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            number: 3,
            numberTo: null,
            countsAs: 1,
            title: 'Stadt',
          }),
        })
      );
    });

    it('lets a left-out countsAs follow the numbers only when an update changes how many the issue covers', async () => {
      const { service, prisma } = makeService();
      prisma.printIssue.findUnique.mockResolvedValue(
        issue({ number: 3 }) as never
      );

      await service.update('issue-1', input({ number: 3, numberTo: 4 }));

      expect(prisma.printIssue.update).toHaveBeenLastCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ numberTo: 4, countsAs: 2 }),
        })
      );

      prisma.printIssue.findUnique.mockResolvedValue(
        issue({ number: 3, numberTo: 4, countsAs: 1 }) as never
      );

      await service.update('issue-1', input({ number: 5, numberTo: 6 }));

      expect(prisma.printIssue.update).toHaveBeenLastCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            number: 5,
            numberTo: 6,
            countsAs: 1,
          }),
        })
      );
    });

    it('makes a double issue count as the numbers it covers when an update sets countsAs to null', async () => {
      const { service, prisma } = makeService();
      prisma.printIssue.findUnique.mockResolvedValue(
        issue({ number: 3, numberTo: 4, countsAs: 1 }) as never
      );

      await service.update('issue-1', input({ number: 3, countsAs: null }));

      expect(prisma.printIssue.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ numberTo: 4, countsAs: 2 }),
        })
      );
    });

    it('keeps an imported historic issue historic when it is corrected', async () => {
      const { service, prisma } = makeService();
      prisma.printIssue.findUnique.mockResolvedValue(
        issue({ status: 'historic' }) as never
      );

      await service.update(
        'issue-1',
        input({ issueDate: '2026-10-14', number: 6, year: 2026 })
      );

      expect(prisma.printIssue.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ status: 'historic', number: 6 }),
        })
      );
    });

    it('drops a computed list when an edit changes what it was computed from', async () => {
      const { service, prisma } = makeService();
      prisma.printIssue.findUnique.mockResolvedValue(
        issue({ pendingRunAt: computedAt }) as never
      );

      await service.update('issue-1', input({ issueDate: '2027-01-16' }));
      expect(prisma.printIssue.update).toHaveBeenLastCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ pendingRun: Prisma.DbNull }),
        })
      );

      await service.update(
        'issue-1',
        input({ options: options({ includeBexio: false }) })
      );
      expect(prisma.printIssue.update).toHaveBeenLastCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ pendingRun: Prisma.DbNull }),
        })
      );

      // the label and what the issue counts as go into the list
      await service.update('issue-1', input({ number: 1, numberTo: 2 }));
      expect(prisma.printIssue.update).toHaveBeenLastCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ pendingRun: Prisma.DbNull }),
        })
      );

      prisma.printIssue.findUnique.mockResolvedValue(
        issue({ numberTo: 2, countsAs: 2, pendingRunAt: computedAt }) as never
      );
      await service.update(
        'issue-1',
        input({ number: 1, numberTo: 2, countsAs: 1 })
      );
      expect(prisma.printIssue.update).toHaveBeenLastCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ pendingRun: Prisma.DbNull }),
        })
      );

      prisma.printIssue.findUnique.mockResolvedValue(
        issue({ pendingRunAt: computedAt }) as never
      );
      await service.update(
        'issue-1',
        input({ note: 'only the note', title: 'only the topic' })
      );
      expect(
        prisma.printIssue.update.mock.calls.at(-1)![0].data
      ).not.toHaveProperty('pendingRun');
    });

    it('keeps an issue running subscriptions start with', async () => {
      const { service, prisma } = makeService();
      prisma.subscription.count.mockResolvedValue(2 as never);

      await expect(service.delete('issue-1')).rejects.toThrow(
        '2 subscriptions start with this issue'
      );
      // an ended subscription cannot be given another first issue
      expect(prisma.subscription.count).toHaveBeenCalledWith({
        where: { firstPrintIssueId: 'issue-1', deactivation: null },
      });
      expect(prisma.printIssue.delete).not.toHaveBeenCalled();
      expect(prisma.subscription.updateMany).not.toHaveBeenCalled();
    });

    describe('«Abo-Start» of the subscriptions around an issue', () => {
      const previous = { id: 'issue-0' };
      // the issue before another in ship order; the overlap check asks too
      const withPrevious = (
        prisma: ReturnType<typeof makePrisma>,
        found: { id: string } | null = previous
      ) =>
        prisma.printIssue.findFirst.mockImplementation((async (args: any) =>
          args?.orderBy ? found : null) as never);
      const previousOf = (prisma: ReturnType<typeof makePrisma>) =>
        (prisma.printIssue.findFirst.mock.calls as any[])
          .map(([args]) => args)
          .find(args => args?.orderBy);

      it('lets ended subscriptions that start with a deleted issue start after the one before it', async () => {
        const { service, prisma } = makeService();
        withPrevious(prisma);

        await service.delete('issue-1');

        expect(previousOf(prisma)).toEqual({
          where: {
            OR: [
              { issueDate: { lt: issue().issueDate } },
              { issueDate: issue().issueDate, number: { lt: issue().number } },
            ],
          },
          orderBy: [{ issueDate: 'desc' }, { number: 'desc' }],
          select: { id: true },
        });
        expect(prisma.subscription.updateMany).toHaveBeenCalledWith({
          where: { firstPrintIssueId: 'issue-1' },
          data: { firstPrintIssueId: 'issue-0', firstPrintIssueAfter: true },
        });
        expect(
          prisma.subscription.updateMany.mock.invocationCallOrder[0]
        ).toBeLessThan(prisma.printIssue.delete.mock.invocationCallOrder[0]);
      });

      it('leaves them without a first issue when the deleted one was the first', async () => {
        const { service, prisma } = makeService();
        withPrevious(prisma, null);

        await service.delete('issue-1');

        expect(prisma.subscription.updateMany).toHaveBeenCalledWith({
          where: { firstPrintIssueId: 'issue-1' },
          data: { firstPrintIssueId: null, firstPrintIssueAfter: false },
        });
      });

      // The reader chose the upcoming issue before staff created it.
      it('starts the subscriptions waiting for the next issue with a new issue', async () => {
        const { service, prisma } = makeService();
        withPrevious(prisma);

        const created = await service.create(input() as never);

        expect(prisma.subscription.updateMany).toHaveBeenCalledWith({
          where: { firstPrintIssueId: 'issue-0', firstPrintIssueAfter: true },
          data: { firstPrintIssueId: created.id, firstPrintIssueAfter: false },
        });
      });

      it('has nobody waiting for the very first issue', async () => {
        const { service, prisma } = makeService();
        withPrevious(prisma, null);

        await service.create(input() as never);

        expect(prisma.subscription.updateMany).not.toHaveBeenCalled();
      });

      it('does the same for an issue moved to another ship day, and not for any other edit', async () => {
        const { service, prisma } = makeService();
        withPrevious(prisma);

        await service.update(
          'issue-1',
          input({
            number: issue().number,
            year: issue().year,
            issueDate: dbDateToYmd(issue().issueDate),
            note: 'only a note',
          }) as never
        );
        expect(prisma.subscription.updateMany).not.toHaveBeenCalled();

        await service.update(
          'issue-1',
          input({
            number: issue().number,
            year: issue().year,
            issueDate: '2027-02-20',
          }) as never
        );
        expect(prisma.subscription.updateMany).toHaveBeenCalledWith({
          where: { firstPrintIssueId: 'issue-0', firstPrintIssueAfter: true },
          data: { firstPrintIssueId: 'issue-1', firstPrintIssueAfter: false },
        });
      });

      describe('a start stored as a day, with no issue on or after it yet', () => {
        const day = (ymd: string) => new Date(`${ymd}T00:00:00.000Z`);
        // the first issue on or after a day, by the days the issues ship on
        const withIssues = (
          prisma: ReturnType<typeof makePrisma>,
          issues: { id: string; ymd: string }[]
        ) =>
          prisma.printIssue.findFirst.mockImplementation((async (args: any) => {
            const from = args?.where?.issueDate?.gte as Date | undefined;

            if (!from) {
              return null;
            }

            return (
              issues
                .filter(({ ymd }) => day(ymd) >= from)
                .sort((a, b) => a.ymd.localeCompare(b.ymd))
                .map(({ id }) => ({ id }))[0] ?? null
            );
          }) as never);

        it('asks for the days a new issue covers, and for no later one', async () => {
          const { service, prisma } = makeService();

          await service.create(input({ issueDate: '2027-02-20' }) as never);

          expect(prisma.subscription.findMany).toHaveBeenCalledWith({
            where: {
              firstPrintIssueId: null,
              firstPrintIssueFrom: { not: null, lte: day('2027-02-20') },
            },
            select: { id: true, firstPrintIssueFrom: true },
          });
          expect(prisma.subscription.updateMany).not.toHaveBeenCalled();
        });

        it('starts them with the first issue on or after their day, which need not be the new one', async () => {
          const { service, prisma } = makeService();
          prisma.subscription.findMany.mockResolvedValue([
            { id: 's1', firstPrintIssueFrom: day('2027-02-01') },
            { id: 's2', firstPrintIssueFrom: day('2027-02-01') },
            // stored by the old code while a release rolled out
            { id: 's3', firstPrintIssueFrom: day('2026-10-14') },
          ]);
          withIssues(prisma, [
            { id: 'issue-old', ymd: '2026-10-14' },
            { id: 'issue-new', ymd: '2027-02-20' },
          ]);

          await service.create(input({ issueDate: '2027-02-20' }) as never);

          expect(prisma.subscription.updateMany).toHaveBeenCalledWith({
            where: { id: { in: ['s1', 's2'] } },
            data: {
              firstPrintIssueId: 'issue-new',
              firstPrintIssueAfter: false,
            },
          });
          expect(prisma.subscription.updateMany).toHaveBeenCalledWith({
            where: { id: { in: ['s3'] } },
            data: {
              firstPrintIssueId: 'issue-old',
              firstPrintIssueAfter: false,
            },
          });
          expect(prisma.subscription.updateMany).toHaveBeenCalledTimes(2);
        });

        it('does the same for an issue moved to another ship day, and not for any other edit', async () => {
          const { service, prisma } = makeService();
          prisma.subscription.findMany.mockResolvedValue([
            { id: 's1', firstPrintIssueFrom: day('2027-02-01') },
          ]);
          withIssues(prisma, [{ id: 'issue-1', ymd: '2027-02-20' }]);

          await service.update(
            'issue-1',
            input({
              number: issue().number,
              year: issue().year,
              issueDate: dbDateToYmd(issue().issueDate),
              note: 'only a note',
            }) as never
          );
          expect(prisma.subscription.findMany).not.toHaveBeenCalled();

          await service.update(
            'issue-1',
            input({
              number: issue().number,
              year: issue().year,
              issueDate: '2027-02-20',
            }) as never
          );
          expect(prisma.subscription.updateMany).toHaveBeenCalledWith({
            where: { id: { in: ['s1'] } },
            data: { firstPrintIssueId: 'issue-1', firstPrintIssueAfter: false },
          });
        });
      });
    });

    it('deletes an issue only while no list was handed over', async () => {
      const { service, prisma } = makeService();
      prisma.printIssue.findUnique.mockResolvedValue(
        issue({ deliveries: [delivery({ deliveredAt: null })] }) as never
      );
      await service.delete('issue-1');
      expect(prisma.printIssue.delete).toHaveBeenCalledWith({
        where: { id: 'issue-1' },
      });

      prisma.printIssue.findUnique.mockResolvedValue(
        issue({ deliveries: [delivery({ deliveredAt: NOW })] }) as never
      );
      await expect(service.delete('issue-1')).rejects.toBeInstanceOf(
        BadRequestException
      );
    });

    it('duplicates an issue as the next number with the same options and no ship day', async () => {
      const { service, prisma } = makeService();
      prisma.printIssue.findUnique.mockResolvedValue(
        issue({
          number: 3,
          year: 2027,
          imageId: 'img-1',
          options: options({ includeUpcoming: true }),
        }) as never
      );
      prisma.printIssue.findMany.mockResolvedValue([
        issue({ number: 3 }),
        issue({ number: 1 }),
      ] as never);

      const copy = await service.duplicate('issue-1');

      expect(prisma.printIssue.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            number: 4,
            year: 2027,
            status: 'open',
            options: options({ includeUpcoming: true }),
          }),
        })
      );
      // each issue has its own cover: the copy starts without one
      expect(
        prisma.printIssue.create.mock.calls.at(-1)?.[0].data
      ).not.toHaveProperty('imageId');
      expect(copy).toBeDefined();
    });

    it('numbers a duplicate after the last number of a double issue, as a single issue without topic', async () => {
      const { service, prisma } = makeService();
      prisma.printIssue.findUnique.mockResolvedValue(
        issue({
          number: 3,
          numberTo: 4,
          countsAs: 2,
          title: 'Wem gehört die Stadt?',
        }) as never
      );
      prisma.printIssue.findMany.mockResolvedValue([
        { number: 3, numberTo: 4 },
        { number: 2, numberTo: null },
      ] as never);

      await service.duplicate('issue-1');

      expect(prisma.printIssue.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          select: { number: true, numberTo: true },
        })
      );
      const data = prisma.printIssue.create.mock.calls.at(-1)?.[0].data;
      expect(data).toMatchObject({ number: 5, numberTo: null, countsAs: 1 });
      expect(data).not.toHaveProperty('title');
    });
  });

  describe('numbers that run on («#117»)', () => {
    const continuous = (prisma: ReturnType<typeof makePrisma>) =>
      prisma.setting.findUnique.mockImplementation((async ({
        where,
      }: {
        where: { name: string };
      }) =>
        where.name === 'printIssueNumbering' ? { value: 'continuous' }
        : where.name === 'printIssueLabelFormat' ? { value: '#{range}' }
        : null) as never);

    it('numbers a duplicate after the highest number of any year', async () => {
      const { service, prisma } = makeService();
      continuous(prisma);
      prisma.printIssue.findUnique.mockResolvedValue(
        issue({ number: 117, year: 2026 }) as never
      );
      prisma.printIssue.findMany.mockResolvedValue([
        { number: 116, numberTo: null },
        { number: 117, numberTo: null },
      ] as never);

      await service.duplicate('issue-1');

      expect(prisma.printIssue.findMany).toHaveBeenCalledWith({
        where: {},
        select: { number: true, numberTo: true },
      });
      expect(
        prisma.printIssue.create.mock.calls.at(-1)?.[0].data
      ).toMatchObject(
        // the year follows the ship day it keeps: 15.01.2027
        { number: 118, year: 2027 }
      );
    });

    it('refuses a number taken in any year, naming both as the medium writes them', async () => {
      const { service, prisma } = makeService();
      continuous(prisma);
      prisma.printIssue.findFirst.mockResolvedValue(
        issue({ id: 'issue-0', number: 117, year: 2026 }) as never
      );

      await expect(service.create(input({ number: 117 }))).rejects.toThrow(
        new ConflictException('#117 overlaps issue #117.')
      );
      expect(
        prisma.printIssue.findFirst.mock.calls[0]?.[0].where
      ).not.toHaveProperty('year');
    });

    it('takes the year from the ship day, whatever the input says', async () => {
      const { service, prisma } = makeService();
      continuous(prisma);

      await service.create(
        input({ number: 118, year: 1999, issueDate: '2027-03-01' })
      );

      expect(
        prisma.printIssue.create.mock.calls.at(-1)?.[0].data
      ).toMatchObject({ number: 118, year: 2027 });
    });

    it('names a taken number as the medium writes it', async () => {
      const { service, prisma } = makeService();
      continuous(prisma);
      prisma.printIssue.create.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('unique', {
          code: 'P2002',
          clientVersion: 'test',
        })
      );

      await expect(service.create(input({ number: 118 }))).rejects.toThrow(
        new ConflictException('Issue #118 exists already.')
      );
    });
  });

  describe('compute: the mode follows the state', () => {
    it('records the api key next to its creator on everything it does', async () => {
      const { service, prisma } = makeService();
      const key = by('creator-1', 'key-1');

      await service.computeRun('issue-1', key);

      expect(prisma.printIssue.update).toHaveBeenLastCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            pendingRunByUserId: 'creator-1',
            pendingRunByApiTokenId: 'key-1',
          }),
        })
      );

      prisma.printIssueDelivery.findUnique.mockResolvedValue(
        delivery() as never
      );
      await service.deliver('del-0', key);

      expect(prisma.printIssueDelivery.updateMany).toHaveBeenLastCalledWith({
        where: { id: 'del-0', deliveredAt: null },
        data: {
          deliveredAt: NOW,
          deliveredByUserId: 'creator-1',
          deliveredByApiTokenId: 'key-1',
        },
      });

      prisma.printIssue.findUnique.mockResolvedValue(
        issue({ deliveries: [delivery({ deliveredAt: NOW })] }) as never
      );
      await service.close('issue-1', key);

      expect(prisma.printIssue.update).toHaveBeenLastCalledWith(
        expect.objectContaining({
          data: {
            status: 'closed',
            closedAt: NOW,
            closedByUserId: 'creator-1',
            closedByApiTokenId: 'key-1',
          },
        })
      );
    });

    it('computes the export of an issue without deliveries, stores the run and names who computed it', async () => {
      const { service, prisma, exporter } = makeService();
      const editor = { id: 'editor-1', name: 'Muster', firstName: 'Maria' };
      prisma.printIssue.update.mockResolvedValueOnce(
        issue({ pendingRunBy: editor }) as never
      );

      const run = await service.computeRun('issue-1', by('editor-1'));

      expect(exporter.compute).toHaveBeenCalledWith(issue(), {
        options: options(),
      });
      expect(prisma.printIssue.update).toHaveBeenCalledWith({
        where: { id: 'issue-1' },
        data: {
          pendingRun: storedRun(exportResult()),
          pendingRunAt: NOW,
          pendingRunByUserId: 'editor-1',
          pendingRunByApiTokenId: null,
        },
        select: {
          id: true,
          pendingRunBy: { select: { id: true, name: true, firstName: true } },
          pendingRunByApiToken: { select: { id: true, name: true } },
        },
      });
      expect(run).toMatchObject({
        mode: 'export',
        batch: 0,
        computedAt: NOW,
        computedBy: editor,
      });
    });

    it('re-runs the newest delivery while it is not handed over', async () => {
      const { service, prisma, exporter } = makeService();
      prisma.printIssue.findUnique.mockResolvedValue(
        issue({ deliveries: [delivery({ id: 'del-0', batch: 0 })] }) as never
      );

      const run = await service.computeRun('issue-1', by('editor-1'));

      // the rows of the delivery being replaced do not count as already exported
      expect(exporter.compute).toHaveBeenCalledWith(expect.anything(), {
        options: options(),
      });
      expect(run).toMatchObject({
        mode: 'replace',
        deliveryId: 'del-0',
        batch: 0,
      });
    });

    it('computes a Nachlieferung once every delivery is handed over', async () => {
      const { service, prisma, exporter } = makeService();
      prisma.printIssue.findUnique.mockResolvedValue(
        issue({
          deliveries: [delivery({ id: 'del-0', deliveredAt: NOW })],
        }) as never
      );
      prisma.printIssueRecipient.findMany.mockResolvedValue([
        { subscriptionId: 's0', bexioInvoiceId: null, bexioContactId: null },
        { subscriptionId: null, bexioInvoiceId: 42, bexioContactId: 7 },
        // a contact linked to a payer of a contact group: no invoice
        { subscriptionId: null, bexioInvoiceId: null, bexioContactId: 9 },
      ] as never);
      exporter.compute.mockResolvedValue(exportResult(['Late']));

      const run = await service.computeRun('issue-1', by('editor-1'));

      expect(prisma.printIssueRecipient.findMany).toHaveBeenCalledWith({
        where: { issueId: 'issue-1' },
        select: {
          subscriptionId: true,
          bexioInvoiceId: true,
          bexioContactId: true,
        },
      });
      expect(exporter.compute).toHaveBeenCalledWith(expect.anything(), {
        options: options(),
        // the ship day lies ahead of today, so it still decides
        evaluateAt: '2027-01-15',
        excludeSubscriptionIds: ['s0'],
        // per invoice and recipient: another recipient of invoice 42 is still due
        excludeBexioRecipients: ['42:7', 'link:9'],
      });
      expect(run).toMatchObject({
        mode: 'supplement',
        batch: 1,
        filename: 'druckliste-1.27-2027-01-15-nachlieferung-1.csv',
      });
      expect(run.rows[0]).toMatchObject({ hinweis: 'Nachlieferung 1' });
    });

    it('evaluates a Nachlieferung as of today once the ship day has passed', async () => {
      const { service, prisma, exporter } = makeService();
      prisma.printIssue.findUnique.mockResolvedValue(
        issue({ deliveries: [delivery({ deliveredAt: NOW })] }) as never
      );
      vi.setSystemTime(new Date('2027-02-01T10:00:00.000Z'));

      await service.computeRun('issue-1', by('editor-1'));

      expect(exporter.compute).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ evaluateAt: '2027-02-01' })
      );
      vi.setSystemTime(NOW);
    });

    it('has nothing to compute for a closed or a historic issue', async () => {
      const { service, prisma } = makeService();

      prisma.printIssue.findUnique.mockResolvedValue(
        issue({ status: 'closed' }) as never
      );
      await expect(
        service.computeRun('issue-1', by('editor-1'))
      ).rejects.toBeInstanceOf(BadRequestException);
      prisma.printIssue.findUnique.mockResolvedValue(
        issue({ status: 'historic' }) as never
      );
      await expect(
        service.computeRun('issue-1', by('editor-1'))
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('hands back the stored run, or nothing', async () => {
      const { service, prisma } = makeService();
      prisma.printIssue.findUnique.mockResolvedValue(
        issue({
          pendingRun: storedRun(exportResult()),
          pendingRunAt: computedAt,
          pendingRunBy: { id: 'editor-1', name: 'Muster', firstName: 'Maria' },
        }) as never
      );

      const run = await service.storedRun('issue-1');
      expect(run).toMatchObject({
        mode: 'export',
        computedAt,
        computedBy: { name: 'Muster' },
      });
      expect(run!.rows.map(r => r.name)).toEqual(['Alpha', 'Beta']);

      prisma.printIssue.findUnique.mockResolvedValue(issue() as never);
      expect(await service.storedRun('issue-1')).toBeNull();
    });
  });

  describe('export: writes exactly the stored run', () => {
    const withRun = (
      prisma: ReturnType<typeof makePrisma>,
      run: Record<string, unknown>,
      extra: Record<string, unknown> = {}
    ) => {
      // the database copies as many rows as the stored run holds
      prisma.$executeRaw.mockResolvedValue(
        (run['recipients'] as unknown[]).length
      );

      return prisma.printIssue.findUnique.mockResolvedValue(
        issue({
          pendingRun: run,
          pendingRunAt: computedAt,
          pendingRunByUserId: 'editor-1',
          pendingRunByApiTokenId: null,
          ...extra,
        }) as never
      );
    };

    /** The statement that copied the rows: its SQL and its parameters. */
    const copied = (prisma: ReturnType<typeof makePrisma>) => {
      expect(prisma.$executeRaw).toHaveBeenCalledTimes(1);
      const [statement] = prisma.$executeRaw.mock.calls[0] as unknown as [
        Prisma.Sql,
      ];

      return { sql: statement.sql, values: statement.values };
    };

    it("copies the rows inside the database in one statement, within prisma's default transaction time", async () => {
      const { service, prisma } = makeService();
      withRun(
        prisma,
        storedRun(exportResult(Array.from({ length: 4200 }, (_, i) => `R${i}`)))
      );

      await service.exportRun('issue-1', by('editor-2'), computedAt);

      expect(prisma.$transaction).toHaveBeenCalledWith(expect.any(Function));
      expect(prisma.printIssueRecipient.createMany).not.toHaveBeenCalled();
      const { sql, values } = copied(prisma);
      expect(sql).toMatch(/INSERT INTO "print\.issue_recipients"/);
      expect(sql).toMatch(
        /jsonb_array_elements\(\w+\."pendingRun"->'recipients'\) WITH ORDINALITY/
      );
      // only the ids travel, never the rows
      expect(values).toEqual(['del-new', 0, 'issue-1', computedAt]);
    });

    it('stores the bexio period of a row as calendar days and keeps every column', async () => {
      const { service, prisma } = makeService();
      withRun(prisma, storedRun(exportResult(['Bib'])));

      await service.exportRun('issue-1', by('editor-1'), computedAt);

      const { sql } = copied(prisma);
      for (const column of [
        'issueId',
        'deliveryId',
        'batch',
        'position',
        'source',
        'reason',
        'copies',
        'userId',
        'subscriptionId',
        'periodId',
        'bexioInvoiceId',
        'bexioContactId',
        'bexioPeriodFrom',
        'bexioPeriodTo',
        'snapshot',
      ]) {
        expect(sql).toContain(`"${column}"`);
      }
      expect(sql).toMatch(/->>'bexioPeriodFrom'\)::date/);
      expect(sql).toMatch(/->>'bexioPeriodTo'\)::date/);
    });

    // `->>` answers NULL for a key the run does not have: a misspelt key would
    // be stored as an empty column without any error.
    it('fills each column from the field of the same name of a stored row', async () => {
      const { service, prisma } = makeService();
      const result = exportResult(['Bib']);
      withRun(prisma, storedRun(result));

      await service.exportRun('issue-1', by('editor-1'), computedAt);

      const { sql } = copied(prisma);
      const columns = [
        ...sql.match(/INSERT INTO [^(]+\(([^)]+)\)/)![1].matchAll(/"(\w+)"/g),
      ].map(([, column]) => column);
      const selected = sql
        .match(/SELECT([\s\S]+?)FROM/)![1]
        .split(/,(?![^()]*\))/)
        .map(expression => expression.trim());

      expect(selected).toHaveLength(columns.length);
      const fromRow = columns.filter((_, i) => selected[i].includes('item.r'));
      expect(fromRow).toEqual(Object.keys(result.recipients[0]));
      for (const [i, column] of columns.entries()) {
        if (fromRow.includes(column)) {
          expect(selected[i]).toMatch(new RegExp(`item\\.r->>?'${column}'`));
        }
      }
    });

    it('refuses when the database holds another run than the one checked, writing nothing', async () => {
      const { service, prisma } = makeService();
      withRun(prisma, storedRun(exportResult(['A', 'B'])));
      // computed again between the check and the copy
      prisma.$executeRaw.mockResolvedValue(0);

      await expect(
        service.exportRun('issue-1', by('editor-2'), computedAt)
      ).rejects.toBeInstanceOf(ConflictException);
      expect(prisma.printIssue.updateMany).not.toHaveBeenCalled();
    });

    it('asks to compute again when someone on the list was deleted since, writing nothing', async () => {
      const { service, prisma } = makeService();
      withRun(prisma, storedRun(exportResult(['A', 'B'])));
      prisma.$executeRaw.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError(
          'Raw query failed. Code: `23503`. Message: `insert or update on table "print.issue_recipients" violates foreign key constraint "print.issue_recipients_userId_fkey"`',
          { code: 'P2010', clientVersion: 'test' }
        )
      );

      await expect(
        service.exportRun('issue-1', by('editor-2'), computedAt)
      ).rejects.toThrow(
        new ConflictException(
          'A person, subscription or period on the list was deleted in the meantime; compute the list again.'
        )
      );
      expect(prisma.printIssue.updateMany).not.toHaveBeenCalled();
    });

    it('creates the export delivery as batch 0 and clears the run', async () => {
      const { service, prisma, exporter } = makeService();
      const many = exportResult(
        Array.from({ length: 1201 }, (_, i) => `R${i}`)
      );
      withRun(prisma, storedRun(many));

      await service.exportRun('issue-1', by('editor-2'), computedAt);

      expect(exporter.compute).not.toHaveBeenCalled();
      expect(prisma.printIssueDelivery.create).toHaveBeenCalledWith({
        data: {
          issueId: 'issue-1',
          batch: 0,
          createdByUserId: 'editor-2',
          createdByApiTokenId: null,
          options: options(),
          rowCount: 1201,
          copyCount: 1201,
          summary: many.summary,
          filename: 'druckliste-1.27-2027-01-15.csv',
        },
      });
      expect(copied(prisma).values).toEqual([
        'del-new',
        0,
        'issue-1',
        computedAt,
      ]);
      expect(prisma.printIssue.updateMany).toHaveBeenCalledWith({
        where: { id: 'issue-1', pendingRunAt: computedAt },
        data: {
          pendingRun: Prisma.DbNull,
          pendingRunAt: null,
          pendingRunByUserId: null,
          pendingRunByApiTokenId: null,
        },
      });
    });

    it('replaces a delivery that is not handed over: its rows go, the row keeps its batch', async () => {
      const { service, prisma } = makeService();
      withRun(
        prisma,
        storedRun(exportResult(['Neu']), {
          mode: 'replace',
          deliveryId: 'del-0',
        }),
        {
          deliveries: [delivery({ id: 'del-0' })],
        }
      );
      prisma.printIssueDelivery.updateMany.mockResolvedValue({ count: 1 });

      await service.exportRun('issue-1', by('editor-2'), computedAt);

      expect(prisma.printIssueRecipient.deleteMany).toHaveBeenCalledWith({
        where: { deliveryId: 'del-0' },
      });
      expect(prisma.printIssueDelivery.updateMany).toHaveBeenCalledWith({
        where: { id: 'del-0', deliveredAt: null },
        data: expect.objectContaining({
          createdAt: NOW,
          createdByUserId: 'editor-2',
          createdByApiTokenId: null,
          rowCount: 1,
          copyCount: 1,
          options: options(),
        }),
      });
      expect(prisma.printIssueDelivery.create).not.toHaveBeenCalled();
      expect(copied(prisma).values).toEqual([
        'del-0',
        0,
        'issue-1',
        computedAt,
      ]);
    });

    it('refuses to replace a delivery that was handed over in the meantime, writing nothing', async () => {
      const { service, prisma } = makeService();
      withRun(
        prisma,
        storedRun(exportResult(), { mode: 'replace', deliveryId: 'del-0' }),
        {
          deliveries: [delivery({ id: 'del-0', deliveredAt: NOW })],
        }
      );

      await expect(
        service.exportRun('issue-1', by('editor-2'), computedAt)
      ).rejects.toBeInstanceOf(ConflictException);
      expect(prisma.printIssueRecipient.deleteMany).not.toHaveBeenCalled();
      expect(prisma.$executeRaw).not.toHaveBeenCalled();
    });

    it('appends a Nachlieferung as the next batch', async () => {
      const { service, prisma } = makeService();
      withRun(
        prisma,
        storedRun(exportResult(['Late']), {
          mode: 'supplement',
          batch: 1,
          filename: 'druckliste-1.27-2027-01-15-nachlieferung-1.csv',
        }),
        { deliveries: [delivery({ deliveredAt: NOW })] }
      );

      await service.exportRun('issue-1', by('editor-2'), computedAt);

      expect(prisma.printIssueDelivery.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          batch: 1,
          filename: 'druckliste-1.27-2027-01-15-nachlieferung-1.csv',
        }),
      });
    });

    it('refuses a Nachlieferung whose batch was taken meanwhile', async () => {
      const { service, prisma } = makeService();
      withRun(
        prisma,
        storedRun(exportResult(['Late']), { mode: 'supplement', batch: 1 }),
        {
          deliveries: [
            delivery({ deliveredAt: NOW }),
            delivery({ id: 'del-1', batch: 1, deliveredAt: NOW }),
          ],
        }
      );

      await expect(
        service.exportRun('issue-1', by('editor-2'), computedAt)
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('refuses without a run, with a replaced run, and with a run older than 24 hours', async () => {
      const { service, prisma } = makeService();

      await expect(
        service.exportRun('issue-1', by('editor-1'), computedAt)
      ).rejects.toBeInstanceOf(BadRequestException);

      withRun(prisma, storedRun(exportResult()));
      await expect(
        service.exportRun(
          'issue-1',
          by('editor-1'),
          new Date('2026-12-20T08:00:00.000Z')
        )
      ).rejects.toBeInstanceOf(ConflictException);

      const old = new Date('2026-12-19T09:59:00.000Z');
      withRun(prisma, storedRun(exportResult()), { pendingRunAt: old });
      await expect(
        service.exportRun('issue-1', by('editor-1'), old)
      ).rejects.toThrow(/24/);
      expect(prisma.$executeRaw).not.toHaveBeenCalled();
    });

    it('refuses to export into a closed issue, writing nothing', async () => {
      const { service, prisma } = makeService();
      withRun(
        prisma,
        storedRun(exportResult(['Late']), { mode: 'supplement', batch: 1 }),
        {
          status: 'closed',
          deliveries: [delivery({ deliveredAt: NOW })],
        }
      );

      await expect(
        service.exportRun('issue-1', by('editor-1'), computedAt)
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.printIssueDelivery.create).not.toHaveBeenCalled();
      expect(prisma.$executeRaw).not.toHaveBeenCalled();
    });

    it('stores an empty Nachlieferung as nothing and just drops the run', async () => {
      const { service, prisma } = makeService();
      withRun(
        prisma,
        storedRun(exportResult([]), { mode: 'supplement', batch: 1 }),
        {
          deliveries: [delivery({ deliveredAt: NOW })],
        }
      );

      await service.exportRun('issue-1', by('editor-1'), computedAt);

      expect(prisma.printIssueDelivery.create).not.toHaveBeenCalled();
      expect(prisma.printIssue.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ pendingRun: Prisma.DbNull }),
        })
      );
    });
  });

  describe('deliveries: hand over, take back, delete', () => {
    it('takes back the newest delivery of the newest issue with lists: a draft again, the run computed on it dropped', async () => {
      const { service, prisma } = makeService();
      const handedOver = delivery({
        deliveredAt: NOW,
        deliveredByUserId: 'editor-1',
        deliveredByApiTokenId: null,
      });
      prisma.printIssueDelivery.findUnique.mockResolvedValue(
        handedOver as never
      );
      prisma.printIssue.findUnique.mockResolvedValue(
        issue({ deliveries: [handedOver] }) as never
      );

      await service.undeliver('del-0');

      // no issue shipping later has a list built on this one
      expect(prisma.printIssue.findFirst).toHaveBeenCalledWith({
        where: {
          OR: [
            { issueDate: { gt: new Date('2027-01-15T00:00:00.000Z') } },
            {
              issueDate: new Date('2027-01-15T00:00:00.000Z'),
              number: { gt: 1 },
            },
          ],
          deliveries: { some: {} },
        },
        orderBy: [{ issueDate: 'asc' }, { number: 'asc' }],
        select: { number: true, numberTo: true, year: true },
      });
      expect(prisma.printIssueDelivery.updateMany).toHaveBeenCalledWith({
        where: { id: 'del-0', deliveredAt: { not: null } },
        data: {
          deliveredAt: null,
          deliveredByUserId: null,
          deliveredByApiTokenId: null,
        },
      });
      expect(prisma.printIssue.update).toHaveBeenCalledWith({
        where: { id: 'issue-1' },
        data: {
          pendingRun: Prisma.DbNull,
          pendingRunAt: null,
          pendingRunByUserId: null,
          pendingRunByApiTokenId: null,
        },
        select: { id: true },
      });

      prisma.printIssueDelivery.updateMany.mockResolvedValue({ count: 0 });
      await expect(service.undeliver('del-0')).rejects.toBeInstanceOf(
        ConflictException
      );
    });

    it('takes back neither a draft, nor a list of a closed issue, nor one followed by a Nachlieferung, nor one a later issue built on', async () => {
      const { service, prisma } = makeService();
      const handedOver = delivery({
        deliveredAt: NOW,
        deliveredByUserId: 'editor-1',
        deliveredByApiTokenId: null,
      });
      const refused = async () => {
        await expect(service.undeliver('del-0')).rejects.toBeInstanceOf(
          BadRequestException
        );
        expect(prisma.printIssueDelivery.updateMany).not.toHaveBeenCalled();
      };

      // a draft: nothing to take back
      prisma.printIssueDelivery.findUnique.mockResolvedValue(
        delivery() as never
      );
      prisma.printIssue.findUnique.mockResolvedValue(
        issue({ deliveries: [delivery()] }) as never
      );
      await refused();

      // closed: unlock first
      prisma.printIssueDelivery.findUnique.mockResolvedValue(
        handedOver as never
      );
      prisma.printIssue.findUnique.mockResolvedValue(
        issue({ status: 'closed', deliveries: [handedOver] }) as never
      );
      await refused();

      // a Nachlieferung follows: it comes first
      prisma.printIssue.findUnique.mockResolvedValue(
        issue({
          deliveries: [handedOver, delivery({ id: 'del-1', batch: 1 })],
        }) as never
      );
      await refused();

      // 2.27 has a list computed while this one counted
      prisma.printIssue.findUnique.mockResolvedValue(
        issue({ deliveries: [handedOver] }) as never
      );
      prisma.printIssue.findFirst.mockResolvedValue(
        issue({
          id: 'issue-2',
          number: 2,
          issueDate: new Date('2027-03-15T00:00:00.000Z'),
        }) as never
      );
      await expect(service.undeliver('del-0')).rejects.toThrow('2.27');
      expect(prisma.printIssueDelivery.updateMany).not.toHaveBeenCalled();
    });

    it('marks a delivery as handed over, once and for all', async () => {
      const { service, prisma } = makeService();
      prisma.printIssueDelivery.findUnique.mockResolvedValue(
        delivery() as never
      );

      await service.deliver('del-0', by('editor-1'));

      expect(prisma.printIssueDelivery.updateMany).toHaveBeenCalledWith({
        where: { id: 'del-0', deliveredAt: null },
        data: {
          deliveredAt: NOW,
          deliveredByUserId: 'editor-1',
          deliveredByApiTokenId: null,
        },
      });

      prisma.printIssueDelivery.updateMany.mockResolvedValue({ count: 0 });
      await expect(
        service.deliver('del-0', by('editor-1'))
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('drops a list computed to replace the delivery that was handed over', async () => {
      const { service, prisma } = makeService();
      prisma.printIssueDelivery.findUnique.mockResolvedValue(
        delivery() as never
      );

      await service.deliver('del-0', by('editor-1'));

      expect(prisma.printIssue.update).toHaveBeenCalledWith({
        where: { id: 'issue-1' },
        data: {
          pendingRun: Prisma.DbNull,
          pendingRunAt: null,
          pendingRunByUserId: null,
          pendingRunByApiTokenId: null,
        },
        select: { id: true },
      });
    });

    it('deletes a delivery only while it is not handed over', async () => {
      const { service, prisma } = makeService();
      prisma.printIssueDelivery.findUnique.mockResolvedValue(
        delivery() as never
      );
      await service.deleteDelivery('del-0');
      expect(prisma.printIssueDelivery.delete).toHaveBeenCalledWith({
        where: { id: 'del-0' },
      });

      prisma.printIssueDelivery.findUnique.mockResolvedValue(
        delivery({ deliveredAt: NOW }) as never
      );
      await expect(service.deleteDelivery('del-0')).rejects.toBeInstanceOf(
        BadRequestException
      );
    });

    it('drops the list computed for a delivery with the delivery', async () => {
      const { service, prisma } = makeService();
      prisma.printIssueDelivery.findUnique.mockResolvedValue(
        delivery() as never
      );

      await service.deleteDelivery('del-0');

      expect(prisma.printIssue.update).toHaveBeenCalledWith({
        where: { id: 'issue-1' },
        data: {
          pendingRun: Prisma.DbNull,
          pendingRunAt: null,
          pendingRunByUserId: null,
          pendingRunByApiTokenId: null,
        },
        select: { id: true },
      });
    });
  });

  describe('close and reopen', () => {
    it('closes an issue once every delivery is handed over', async () => {
      const { service, prisma } = makeService();
      prisma.printIssue.findUnique.mockResolvedValue(
        issue({ deliveries: [delivery({ deliveredAt: NOW })] }) as never
      );

      await service.close('issue-1', by('editor-1'));

      expect(prisma.printIssue.update).toHaveBeenCalledWith({
        where: { id: 'issue-1' },
        data: {
          status: 'closed',
          closedAt: NOW,
          closedByUserId: 'editor-1',
          closedByApiTokenId: null,
        },
        include: INCLUDE,
      });
    });

    it('refuses to close without a delivery or with one still open', async () => {
      const { service, prisma } = makeService();

      await expect(
        service.close('issue-1', by('editor-1'))
      ).rejects.toBeInstanceOf(BadRequestException);
      prisma.printIssue.findUnique.mockResolvedValue(
        issue({
          deliveries: [
            delivery({ deliveredAt: NOW }),
            delivery({ id: 'del-1', batch: 1 }),
          ],
        }) as never
      );
      await expect(
        service.close('issue-1', by('editor-1'))
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('reopens a closed issue any time', async () => {
      const { service, prisma } = makeService();
      prisma.printIssue.findUnique.mockResolvedValue(
        issue({ status: 'closed' }) as never
      );

      await service.reopen('issue-1');

      expect(prisma.printIssue.update).toHaveBeenCalledWith({
        where: { id: 'issue-1' },
        data: {
          status: 'open',
          closedAt: null,
          closedByUserId: null,
          closedByApiTokenId: null,
        },
        include: INCLUDE,
      });
    });
  });

  describe('csv', () => {
    it('writes one delivery, or every delivery merged in export order', async () => {
      const { service, prisma } = makeService();
      prisma.printIssue.findUnique.mockResolvedValue(
        issue({
          deliveries: [delivery(), delivery({ id: 'del-1', batch: 1 })],
        }) as never
      );
      prisma.printIssueRecipient.findMany.mockResolvedValue([
        { batch: 0, position: 0, snapshot: row('One') },
        { batch: 1, position: 0, snapshot: row('Two') },
      ] as never);

      const merged = await service.csv('issue-1');
      expect(prisma.printIssueRecipient.findMany).toHaveBeenLastCalledWith({
        where: { issueId: 'issue-1' },
        orderBy: [{ batch: 'asc' }, { position: 'asc' }],
        select: { batch: true, position: true, snapshot: true },
      });
      expect(merged).toEqual({
        filename: 'druckliste-1.27-2027-01-15-gesamt.csv',
        csv: toCsv([row('One'), row('Two')]),
      });

      // no slash in a file name: «3/4.27» → «3-4.27»
      prisma.printIssue.findUnique.mockResolvedValue(
        issue({
          number: 3,
          numberTo: 4,
          deliveries: [delivery(), delivery({ id: 'del-1', batch: 1 })],
        }) as never
      );
      expect((await service.csv('issue-1')).filename).toBe(
        'druckliste-3-4.27-2027-01-15-gesamt.csv'
      );

      await service.csv('issue-1', 'del-1');
      expect(prisma.printIssueRecipient.findMany).toHaveBeenLastCalledWith(
        expect.objectContaining({
          where: { issueId: 'issue-1', deliveryId: 'del-1' },
        })
      );
    });

    it("names a single delivery's file after the delivery", async () => {
      const { service, prisma } = makeService();
      prisma.printIssue.findUnique.mockResolvedValue(
        issue({
          deliveries: [
            delivery(),
            delivery({
              id: 'del-1',
              batch: 1,
              filename: 'druckliste-1.27-2027-01-15-nachlieferung-1.csv',
            }),
          ],
        }) as never
      );

      const file = await service.csv('issue-1', 'del-1');

      expect(file.filename).toBe(
        'druckliste-1.27-2027-01-15-nachlieferung-1.csv'
      );
    });

    it('has no file without a delivery', async () => {
      const { service } = makeService();

      await expect(service.csv('issue-1')).rejects.toBeInstanceOf(
        BadRequestException
      );
    });
  });
});
