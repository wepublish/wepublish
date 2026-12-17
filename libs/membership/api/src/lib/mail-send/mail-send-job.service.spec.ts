import { BadRequestException, ForbiddenException } from '@nestjs/common';
import {
  MailAttachmentError,
  MailContext,
  mailLogType,
  SAMPLE_JWT,
} from '@wepublish/mail/api';
import { FeaturesService } from '@wepublish/features/api';
import {
  DocumentAttachmentRenderer,
  LetterContext,
  LetterState,
} from '@wepublish/letter/api';
import {
  LetterAddressPosition,
  LetterDeliveryProduct,
  LetterPrintMode,
  LetterPrintSpectrum,
  MailChannel,
  PrismaClient,
} from '@prisma/client';
import { MailSendJobService } from './mail-send-job.service';
import { MailSendRecipientService } from './mail-send-recipient.service';
import {
  MailAudienceInput,
  MailRecipientBase,
  MailRollingKind,
} from './mail-send.model';
import type { Mock } from 'vitest';
import { version } from 'uuid';

const defaultBuildMailData = vi.fn(
  async ({
    recipient,
    optionalData,
    jwtOverride,
  }: {
    recipient: Record<string, unknown>;
    optionalData: Record<string, unknown>;
    jwtOverride?: string;
  }) => ({
    user: recipient,
    optional: optionalData,
    jwt: jwtOverride ?? 'test-jwt-token',
    currentDate: new Date(),
    purl: '',
    purlCode: '',
    purlQr: '',
  })
);

/** Template data carrying a personal login code, as the purl provider builds it. */
const withPurl = vi.fn(
  async ({
    recipient,
    optionalData,
  }: {
    recipient: Record<string, unknown>;
    optionalData: Record<string, unknown>;
  }) => ({
    user: recipient,
    optional: optionalData,
    jwt: '',
    currentDate: new Date(),
    purl: 'https://zwoelf.example/code/ABCDE-FGHJK',
    purlCode: 'ABCDE-FGHJK',
    purlQr: '<svg/>',
  })
);

const makeService = (
  prisma: any,
  mailContext: any = { sendMail: vi.fn() },
  recipientService: any = {},
  letterContext: any = { sendLetter: vi.fn(), renderLetter: vi.fn() },
  features: any = { isEnabled: vi.fn(async () => true) },
  attachments: any = { placeholders: vi.fn(async () => []) }
) =>
  new MailSendJobService(
    prisma as PrismaClient,
    {
      buildMailData: defaultBuildMailData,
      ...mailContext,
    } as unknown as MailContext,
    letterContext as unknown as LetterContext,
    recipientService as MailSendRecipientService,
    features as FeaturesService,
    attachments as DocumentAttachmentRenderer
  );

const template = (context: string | null) => ({
  id: 'tpl-1',
  name: 'Newsletter',
  context,
});

/**
 * Enough of prisma to exercise the queue: jobs and their recipient rows live in
 * two arrays, so a test can assert what a second run does to rows a first run
 * already touched.
 */
function fakePrisma(
  templateRow: any = template('custom'),
  // The channels the template is written for; its content is the same on each.
  channels: MailChannel[] = [MailChannel.mail, MailChannel.letter]
) {
  const jobs: any[] = [];
  const entries: any[] = [];
  let entrySeq = 0;

  const matches = (row: any, where: any = {}): boolean =>
    Object.entries(where).every(([key, condition]) => {
      if (key === 'OR') {
        return (condition as any[]).some(part => matches(row, part));
      }

      if (
        condition &&
        typeof condition === 'object' &&
        !(condition instanceof Date)
      ) {
        if ('in' in condition) {
          return (condition as any).in.includes(row[key]);
        }
        if ('lt' in condition) {
          return row[key] != null && row[key] < (condition as any).lt;
        }
      }

      return row[key] === condition;
    });

  const apply = (row: any, data: any) => {
    for (const [key, value] of Object.entries(data)) {
      if (value && typeof value === 'object' && 'increment' in (value as any)) {
        row[key] = (row[key] ?? 0) + (value as any).increment;
      } else {
        row[key] = value;
      }
    }
    return row;
  };

  const sortBy = (rows: any[], orderBy: any) => {
    if (!orderBy) {
      return rows;
    }
    const [field, direction] = Object.entries(orderBy)[0] as [string, string];

    return [...rows].sort((a, b) =>
      direction === 'desc' ?
        b[field] > a[field] ?
          1
        : -1
      : a[field] > b[field] ? 1
      : -1
    );
  };

  return {
    jobs,
    entries,
    mailTemplate: { findUnique: vi.fn(async () => templateRow) },
    mailTemplateVariant: {
      findUnique: vi.fn(async ({ where }: any) =>
        channels.includes(where.templateId_channel.channel) ?
          {
            subject: '',
            htmlContent: '',
            textContent: null,
            letterLayoutId: null,
            ...templateRow,
            channel: where.templateId_channel.channel,
          }
        : null
      ),
      findMany: vi.fn(async () => []),
    },
    invoice: { findFirst: vi.fn(async () => null) },
    user: {
      findUnique: vi.fn(async ({ where }: any) => ({
        id: where.id,
        email: `${where.id}@x.ch`,
      })),
    },
    mailSendJob: {
      create: vi.fn(async ({ data }: any) => {
        const { recipients, ...rest } = data;
        const job = {
          id: `job-${jobs.length + 1}`,
          createdAt: new Date(),
          sentCount: 0,
          failedCount: 0,
          sendingCount: 0,
          totalCount: 0,
          resumeCount: 0,
          error: null,
          heartbeatAt: null,
          startedAt: null,
          finishedAt: null,
          recipientsResolvedAt: null,
          ...rest,
        };
        jobs.push(job);

        for (const entry of recipients?.create ?? []) {
          entries.push({
            id: `entry-${entrySeq++}`,
            jobId: job.id,
            state: 'pending',
            attempts: 0,
            error: null,
            sentAt: null,
            mailLogId: null,
            subscriptionId: null,
            ...entry,
          });
        }

        return { ...job, recipients: entries.filter(e => e.jobId === job.id) };
      }),
      findUnique: vi.fn(async ({ where }: any) =>
        jobs.find(job => job.id === where.id)
      ),
      findUniqueOrThrow: vi.fn(async ({ where }: any) => {
        const job = jobs.find(candidate => candidate.id === where.id);
        if (!job) {
          throw new Error('not found');
        }
        return job;
      }),
      findMany: vi.fn(async ({ where, orderBy }: any = {}) =>
        sortBy(
          jobs.filter(job => matches(job, where)),
          orderBy
        )
      ),
      update: vi.fn(async ({ where, data }: any) =>
        apply(
          jobs.find(job => job.id === where.id),
          data
        )
      ),
      updateMany: vi.fn(async ({ where, data }: any) => {
        const affected = jobs.filter(job => matches(job, where));
        affected.forEach(job => apply(job, data));

        return { count: affected.length };
      }),
    },
    mailSendJobRecipient: {
      createMany: vi.fn(async ({ data }: any) => {
        for (const entry of data) {
          entries.push({
            id: `entry-${entrySeq++}`,
            state: 'pending',
            attempts: 0,
            error: null,
            sentAt: null,
            mailLogId: null,
            ...entry,
          });
        }

        return { count: data.length };
      }),
      findMany: vi.fn(async ({ where, orderBy, skip = 0, take }: any = {}) => {
        const found = sortBy(
          entries.filter(entry => matches(entry, where)),
          orderBy
        ).slice(skip);

        return take ? found.slice(0, take) : found;
      }),
      count: vi.fn(
        async ({ where }: any = {}) =>
          entries.filter(entry => matches(entry, where)).length
      ),
      update: vi.fn(async ({ where, data }: any) =>
        apply(
          entries.find(entry => entry.id === where.id),
          data
        )
      ),
      updateMany: vi.fn(async ({ where, data }: any) => {
        const affected = entries.filter(entry => matches(entry, where));
        affected.forEach(entry => apply(entry, data));

        return { count: affected.length };
      }),
      deleteMany: vi.fn(async ({ where }: any) => {
        const kept = entries.filter(entry => !matches(entry, where));
        const count = entries.length - kept.length;
        entries.splice(0, entries.length, ...kept);

        return { count };
      }),
      groupBy: vi.fn(async ({ where }: any) => {
        const counts = new Map<string, number>();

        for (const entry of entries.filter(row => matches(row, where))) {
          counts.set(entry.state, (counts.get(entry.state) ?? 0) + 1);
        }

        return [...counts].map(([state, total]) => ({
          state,
          _count: { _all: total },
        }));
      }),
    },
  };
}

const recipientServiceFor = (users: string[]) => {
  const recipients = users.map(id => ({ user: { id, email: `${id}@x.ch` } }));

  return {
    count: vi.fn(async () => recipients.length),
    countWithoutAddress: vi.fn(async () => 0),
    allowsSubscriptionTemplates: () => false,
    resolvePage: vi.fn(async (_audience: any, skip: number, take: number) =>
      recipients.slice(skip, skip + take)
    ),
    resolveSendPage: vi.fn(async (_audience: any, skip: number, take: number) =>
      recipients.slice(skip, skip + take)
    ),
    loadQueued: vi.fn(
      async (refs: any[]) =>
        new Map(
          refs.map(ref => [
            `${ref.userId}:`,
            { user: { id: ref.userId, email: `${ref.userId}@x.ch` } },
          ])
        )
    ),
  };
};

const audience = { base: MailRecipientBase.allUsers };

const postalUser = {
  id: 'u1',
  email: 'u1@x.ch',
  firstName: 'Jane',
  name: 'Doe',
  address: {
    company: null,
    streetAddress: 'Musterstrasse',
    streetAddressNumber: '7',
    streetAddress2: null,
    streetAddress2Number: null,
    zipCode: '8000',
    city: 'Zürich',
    country: 'CH',
  },
};

type Documents = { documentId: string }[];

/**
 * One row read both ways: the template is the group, its version on the
 * channel asked for carries the words. Each version lists its own documents.
 */
const withVersions = (
  row: Record<string, unknown>,
  documents: { mail?: Documents; letter?: Documents } = {}
) => ({
  mailTemplate: { findUnique: vi.fn(async () => row) },
  mailTemplateVariant: {
    findUnique: vi.fn(async ({ where }: any) => ({
      letterLayoutId: null,
      sameAsMail: false,
      ...row,
      channel: where.templateId_channel.channel,
    })),
    findMany: vi.fn(async () =>
      [MailChannel.mail, MailChannel.letter].map(channel => ({
        channel,
        sameAsMail: false,
        ownAttachments: false,
        attachments: documents[channel] ?? [],
      }))
    ),
  },
});

describe('previewForAudience of a template with a login link', () => {
  const html = '<a href="https://example.com/login?jwt={{jwt}}">Login</a>';
  const jwtGenerator = vi.fn(async (userId: string) => `jwt-for-${userId}`);
  const mailContext = new MailContext({
    prisma: {} as PrismaClient,
    mailProvider: {} as any,
    kv: {} as any,
    jwtGenerator,
  });
  const recipientService = {
    resolvePage: vi.fn(async () => [{ user: postalUser }]),
  };
  const prisma = () =>
    withVersions(
      {
        ...template('custom'),
        subject: '{{jwt}}',
        htmlContent: html,
        textContent: '{{jwt}}',
      },
      { mail: [{ documentId: 'contract' }] }
    );

  beforeEach(() => jwtGenerator.mockClear());

  it('shows a sample token in the mail, never the recipient’s', async () => {
    const render = vi.fn(async () => []);

    const preview = await makeService(
      prisma(),
      { buildMailData: mailContext.buildMailData.bind(mailContext) },
      recipientService,
      undefined,
      undefined,
      { placeholders: vi.fn(), render }
    ).previewForAudience({ mailTemplateId: 'tpl-1', audience });

    expect(preview.subject).toBe(SAMPLE_JWT);
    expect(preview.html).toBe(
      `<a href="https://example.com/login?jwt=${SAMPLE_JWT}">Login</a>`
    );
    expect(preview.text).toBe(SAMPLE_JWT);
    expect(render).toHaveBeenCalledWith(
      ['contract'],
      expect.objectContaining({ jwt: SAMPLE_JWT })
    );
    expect(jwtGenerator).not.toHaveBeenCalled();
  });

  it('shows a sample token in the letter, never the recipient’s', async () => {
    const renderLetter = vi.fn(async () => Buffer.from('%PDF-1.4 preview'));

    await makeService(
      prisma(),
      { buildMailData: mailContext.buildMailData.bind(mailContext) },
      recipientService,
      { renderLetter, resolveLayout: vi.fn(async () => null) }
    ).previewForAudience({
      mailTemplateId: 'tpl-1',
      audience,
      channel: MailChannel.letter,
    });

    expect(renderLetter).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ jwt: SAMPLE_JWT }),
      })
    );
    expect(jwtGenerator).not.toHaveBeenCalled();
  });
});

describe('previewForAudience as a letter', () => {
  const recipientService = {
    resolvePage: vi.fn(async () => [{ user: postalUser }]),
  };

  it('prints the preview on the stationery the template points at', async () => {
    const prisma = fakePrisma({
      ...template('custom'),
      htmlContent: '<p>Hallo</p>',
      subject: 'Brief',
      letterLayoutId: 'layout-1',
    });
    const layout = { headerHtml: '<b>Zwölf</b>' };
    const letterContext = {
      renderLetter: vi.fn(async () => Buffer.from('%PDF-1.4 preview')),
      resolveLayout: vi.fn(async () => layout),
    };

    const preview = await makeService(
      prisma,
      undefined,
      recipientService,
      letterContext
    ).previewForAudience({
      mailTemplateId: 'tpl-1',
      audience,
      channel: MailChannel.letter,
    });

    expect(letterContext.resolveLayout).toHaveBeenCalledWith('layout-1');
    expect(letterContext.renderLetter).toHaveBeenCalledWith(
      expect.objectContaining({ layout })
    );
    expect(Buffer.from(preview.pdf ?? '', 'base64').toString()).toBe(
      '%PDF-1.4 preview'
    );
  });

  it('prints a sample login code on the preview', async () => {
    const prisma = fakePrisma({
      ...template('custom'),
      htmlContent: '<p>{{purlCode}}</p>',
      subject: 'Brief',
    });
    const letterContext = {
      renderLetter: vi.fn(async () => Buffer.from('%PDF-1.4 preview')),
      resolveLayout: vi.fn(async () => null),
    };

    await makeService(
      prisma,
      { buildMailData: withPurl },
      recipientService,
      letterContext
    ).previewForAudience({
      mailTemplateId: 'tpl-1',
      audience,
      channel: MailChannel.letter,
    });

    expect(withPurl).toHaveBeenCalledWith(
      expect.objectContaining({ mode: 'preview', purlOrigin: 'letter' })
    );
    expect(letterContext.renderLetter).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ purlCode: 'ABCDE-FGHJK' }),
      })
    );
  });
});

/**
 * Put a job straight into the fake database. Tests that exercise the send loop
 * do not go through `createJob`, whose fire-and-forget drain would race them.
 */
const seedJob = (
  prisma: any,
  {
    status = 'queued',
    resolved = false,
    states = [] as string[],
    heartbeatAt = null as Date | null,
    resumeCount = 0,
  } = {}
) => {
  const job = {
    id: `job-${prisma.jobs.length + 1}`,
    createdAt: new Date(),
    mailTemplateId: 'tpl-1',
    createdByUserId: 'editor-1',
    audience: 'allUsers',
    recipientFilter: audience,
    status,
    totalCount: states.length,
    sentCount: 0,
    failedCount: 0,
    sendingCount: 0,
    resumeCount,
    error: null,
    startedAt: status === 'queued' ? null : new Date(),
    heartbeatAt,
    finishedAt: null,
    recipientsResolvedAt: resolved ? new Date() : null,
  };
  prisma.jobs.push(job);

  states.forEach((state, position) => {
    prisma.entries.push({
      id: `${job.id}-entry-${position}`,
      jobId: job.id,
      userId: `u${position + 1}`,
      subscriptionId: null,
      position,
      state,
      attempts: state === 'pending' ? 0 : 1,
      error: state === 'failed' ? 'bounced' : null,
      sentAt: null,
      mailLogId: null,
    });
  });

  return job;
};

/** Let a fire-and-forget drain (createJob, resumeJob) run to completion. */
const settle = async (prisma: any) => {
  for (let turn = 0; turn < 500; turn++) {
    await new Promise(resolve => setImmediate(resolve));

    const busy = prisma.jobs.some(
      (job: any) => job.status === 'queued' || job.status === 'running'
    );

    if (!busy) {
      return;
    }
  }
};

describe('MailSendJobService', () => {
  describe('sendToUser', () => {
    it('sends the mail, records the queue entry and marks the job done', async () => {
      const prisma = fakePrisma();
      const mailContext = { sendMail: vi.fn(async () => undefined) };

      const result = await makeService(prisma, mailContext).sendToUser(
        'tpl-1',
        'u1',
        'editor-1'
      );

      expect(mailContext.sendMail).toHaveBeenCalledTimes(1);
      expect((mailContext.sendMail as Mock).mock.calls[0][0]).toMatchObject({
        mailTemplateId: 'tpl-1',
        mailType: mailLogType.Manual,
        optionalData: {},
      });
      expect(
        version((mailContext.sendMail as Mock).mock.calls[0][0].mailLogId)
      ).toBe(7);
      expect(result.status).toBe('done');
      expect(result.sentCount).toBe(1);
      expect(prisma.entries[0]).toMatchObject({ state: 'sent', attempts: 1 });
    });

    it('rejects an unknown user', async () => {
      const prisma = fakePrisma();
      prisma.user.findUnique = vi.fn(async () => null) as any;

      await expect(
        makeService(prisma).sendToUser('tpl-1', 'u1', 'editor-1')
      ).rejects.toThrow(BadRequestException);
    });

    it('marks the job failed when delivery throws', async () => {
      const prisma = fakePrisma();
      const mailContext = {
        sendMail: vi.fn(async () => {
          throw new Error('smtp down');
        }),
      };

      const result = await makeService(prisma, mailContext).sendToUser(
        'tpl-1',
        'u1',
        'editor-1'
      );

      expect(result.status).toBe('failed');
      expect(result.failedCount).toBe(1);
      expect(prisma.entries[0]).toMatchObject({
        state: 'failed',
        error: 'smtp down',
      });
    });
  });

  // The panel on a person's page sends on the channel the editor picked.
  describe('sendToUser as a letter', () => {
    const reachable = {
      id: 'u1',
      email: 'u1@x.ch',
      firstName: 'Ada',
      name: 'Muster',
      address: {
        streetAddress: 'Hauptstrasse',
        streetAddressNumber: '1',
        zipCode: '8000',
        city: 'Zürich',
        country: 'Schweiz',
      },
    };
    const tenantPrint = {
      addressPosition: LetterAddressPosition.right,
      deliveryProduct: LetterDeliveryProduct.fast,
      printMode: LetterPrintMode.duplex,
      printSpectrum: LetterPrintSpectrum.color,
    };
    const letters = (overrides: Record<string, unknown> = {}) => ({
      sendLetter: vi.fn(async () => 'log-1'),
      isConfigured: vi.fn(async () => true),
      resolvePrintDefaults: vi.fn(async () => tenantPrint),
      ...overrides,
    });
    const prismaWith = (user: unknown, channels?: MailChannel[]) => {
      const prisma = fakePrisma(template('custom'), channels);
      prisma.user.findUnique = vi.fn(async () => user) as any;

      return prisma;
    };

    it("posts the letter with the medium's print defaults", async () => {
      const prisma = prismaWith(reachable);
      const mailContext = { sendMail: vi.fn() };
      const letterContext = letters();

      const result = await makeService(
        prisma,
        mailContext,
        {},
        letterContext
      ).sendToUser('tpl-1', 'u1', 'editor-1', MailChannel.letter);

      expect(mailContext.sendMail).not.toHaveBeenCalled();
      expect(letterContext.sendLetter).toHaveBeenCalledTimes(1);
      expect(letterContext.sendLetter).toHaveBeenCalledWith(
        expect.objectContaining({
          mailTemplateId: 'tpl-1',
          recipient: reachable,
          print: tenantPrint,
        })
      );
      expect(prisma.jobs[0]).toMatchObject({
        channel: MailChannel.letter,
        ...tenantPrint,
      });
      expect(result.status).toBe('done');
    });

    it('refuses while letters are not enabled for the medium', async () => {
      const prisma = prismaWith(reachable);
      const letterContext = letters();

      await expect(
        makeService(prisma, undefined, {}, letterContext, {
          isEnabled: vi.fn(async () => false),
        }).sendToUser('tpl-1', 'u1', 'editor-1', MailChannel.letter)
      ).rejects.toThrow(ForbiddenException);
      expect(prisma.jobs).toHaveLength(0);
    });

    it('refuses while no letter integration is set up', async () => {
      const prisma = prismaWith(reachable);
      const letterContext = letters({ isConfigured: vi.fn(async () => false) });

      await expect(
        makeService(prisma, undefined, {}, letterContext).sendToUser(
          'tpl-1',
          'u1',
          'editor-1',
          MailChannel.letter
        )
      ).rejects.toThrow(BadRequestException);
      expect(letterContext.sendLetter).not.toHaveBeenCalled();
      expect(prisma.jobs).toHaveLength(0);
    });

    it('refuses a person without a postal address a letter can go to', async () => {
      const prisma = prismaWith({ ...reachable, address: null });
      const letterContext = letters();

      await expect(
        makeService(prisma, undefined, {}, letterContext).sendToUser(
          'tpl-1',
          'u1',
          'editor-1',
          MailChannel.letter
        )
      ).rejects.toThrow(BadRequestException);
      expect(letterContext.sendLetter).not.toHaveBeenCalled();
      expect(prisma.jobs).toHaveLength(0);
    });

    it('refuses a template without a letter version', async () => {
      const prisma = prismaWith(reachable, [MailChannel.mail]);
      const letterContext = letters();

      await expect(
        makeService(prisma, undefined, {}, letterContext).sendToUser(
          'tpl-1',
          'u1',
          'editor-1',
          MailChannel.letter
        )
      ).rejects.toThrow(BadRequestException);
      expect(prisma.jobs).toHaveLength(0);
    });

    it('sends an email when no channel is named', async () => {
      const prisma = prismaWith(reachable);
      const mailContext = { sendMail: vi.fn(async () => undefined) };
      const letterContext = letters();

      await makeService(prisma, mailContext, {}, letterContext).sendToUser(
        'tpl-1',
        'u1',
        'editor-1'
      );

      expect(mailContext.sendMail).toHaveBeenCalledTimes(1);
      expect(letterContext.sendLetter).not.toHaveBeenCalled();
      expect(prisma.jobs[0].channel).toBe(MailChannel.mail);
    });
  });

  describe('createJob', () => {
    it('creates a queued job with the recipient count and maps the audience', async () => {
      const prisma = fakePrisma();
      const recipientService = recipientServiceFor(['u1', 'u2', 'u3']);

      const job = await makeService(
        prisma,
        { sendMail: vi.fn(async () => undefined) },
        recipientService
      ).createJob(
        {
          mailTemplateId: 'tpl-1',
          audience: { base: MailRecipientBase.hasSubscription },
        },
        'editor-1'
      );

      expect(job.totalCount).toBe(3);
      expect(job.audience).toBe('filteredSubscriptions');

      await settle(prisma);
    });

    it('keeps a rolling range as the dates it meant when the send was created', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date('2026-11-22T12:00:00.000Z'));

      try {
        const prisma = fakePrisma();
        const recipientService = recipientServiceFor(['u1']);

        await makeService(
          prisma,
          { sendMail: vi.fn(async () => undefined) },
          recipientService
        ).createJob(
          {
            mailTemplateId: 'tpl-1',
            audience: {
              base: MailRecipientBase.hasSubscription,
              startsAtRolling: { kind: MailRollingKind.lastDays, days: 30 },
            },
          },
          'editor-1'
        );

        const applied = {
          base: MailRecipientBase.hasSubscription,
          startsAtFrom: new Date('2026-10-23T12:00:00.000Z'),
          startsAtTo: new Date('2026-11-22T12:00:00.000Z'),
        };

        expect(prisma.jobs[0].recipientFilter).toEqual(applied);
        // Counted with the same dates the queue is built from.
        expect(recipientService.count.mock.calls[0][0]).toEqual(applied);

        await settle(prisma);
      } finally {
        vi.useRealTimers();
      }
    });

    it('sends to every recipient of the audience it resolved', async () => {
      const prisma = fakePrisma();
      const recipientService = recipientServiceFor(['u1', 'u2']);
      const mailContext = { sendMail: vi.fn(async () => undefined) };

      await makeService(prisma, mailContext, recipientService).createJob(
        { mailTemplateId: 'tpl-1', audience },
        'editor-1'
      );
      await settle(prisma);

      expect(mailContext.sendMail).toHaveBeenCalledTimes(2);
      expect(prisma.jobs[0].status).toBe('done');
    });
  });

  describe('what a send is about', () => {
    const subscriptionRecipients = () => {
      const recipient = {
        user: { id: 'u1', email: 'u1@x.ch' },
        subscription: { id: 'sub-1' },
      };

      return {
        count: vi.fn(async () => 1),
        countWithoutAddress: vi.fn(async () => 0),
        allowsSubscriptionTemplates: () => true,
        resolveSendPage: vi.fn(async (_audience: any, skip: number) =>
          skip === 0 ? [recipient] : []
        ),
        loadQueued: vi.fn(
          async (refs: any[]) =>
            new Map(
              refs.map(ref => [
                `${ref.userId}:${ref.subscriptionId ?? ''}`,
                recipient,
              ])
            )
        ),
      };
    };
    const subscriptionAudience = { base: MailRecipientBase.hasSubscription };

    it('tells the mail log which subscription and invoice a mail is about', async () => {
      const prisma = fakePrisma(template('renewal'));
      prisma.invoice.findFirst.mockResolvedValue({ id: 'inv-1', items: [] });
      const mailContext = { sendMail: vi.fn(async () => undefined) };

      await makeService(
        prisma,
        mailContext,
        subscriptionRecipients()
      ).createJob(
        { mailTemplateId: 'tpl-1', audience: subscriptionAudience },
        'editor-1'
      );
      await settle(prisma);

      expect((mailContext.sendMail as Mock).mock.calls[0][0]).toMatchObject({
        subscriptionId: 'sub-1',
        invoiceId: 'inv-1',
      });
    });

    it('names no invoice when the template shows none', async () => {
      const prisma = fakePrisma(template('subscription'));
      prisma.invoice.findFirst.mockResolvedValue({ id: 'inv-1', items: [] });
      const mailContext = { sendMail: vi.fn(async () => undefined) };

      await makeService(
        prisma,
        mailContext,
        subscriptionRecipients()
      ).createJob(
        { mailTemplateId: 'tpl-1', audience: subscriptionAudience },
        'editor-1'
      );
      await settle(prisma);

      const sent = (mailContext.sendMail as Mock).mock.calls[0][0];

      expect(sent.subscriptionId).toBe('sub-1');
      expect(sent.invoiceId ?? null).toBeNull();
    });

    it('tells the letter log the same', async () => {
      const prisma = fakePrisma(template('renewal'));
      prisma.invoice.findFirst.mockResolvedValue({ id: 'inv-1', items: [] });
      const letterContext = {
        isConfigured: vi.fn(async () => true),
        sendLetter: vi.fn(async () => 'log-1'),
      };

      await makeService(
        prisma,
        { sendMail: vi.fn() },
        subscriptionRecipients(),
        letterContext
      ).createJob(
        {
          mailTemplateId: 'tpl-1',
          audience: subscriptionAudience,
          channel: MailChannel.letter,
        },
        'editor-1'
      );
      await settle(prisma);

      expect(
        (letterContext.sendLetter as Mock).mock.calls[0][0].log
      ).toMatchObject({ subscriptionId: 'sub-1', invoiceId: 'inv-1' });
    });

    it('names no trigger for a send to people without a subscription', async () => {
      const prisma = fakePrisma();
      const mailContext = { sendMail: vi.fn(async () => undefined) };

      await makeService(
        prisma,
        mailContext,
        recipientServiceFor(['u1'])
      ).createJob({ mailTemplateId: 'tpl-1', audience }, 'editor-1');
      await settle(prisma);

      const sent = (mailContext.sendMail as Mock).mock.calls[0][0];

      expect(sent.subscriptionId ?? null).toBeNull();
      expect(sent.invoiceId ?? null).toBeNull();
    });
  });

  describe('letter channel', () => {
    it('posts letters instead of mails and records the print options', async () => {
      const prisma = fakePrisma();
      const recipientService = recipientServiceFor(['u1', 'u2']);
      const mailContext = { sendMail: vi.fn(async () => undefined) };
      const letterContext = {
        isConfigured: vi.fn(async () => true),
        sendLetter: vi.fn(async () => 'log-1'),
      };

      await makeService(
        prisma,
        mailContext,
        recipientService,
        letterContext
      ).createJob(
        {
          mailTemplateId: 'tpl-1',
          audience,
          channel: MailChannel.letter,
          print: { deliveryProduct: LetterDeliveryProduct.fast },
        },
        'editor-1'
      );
      await settle(prisma);

      expect(mailContext.sendMail).not.toHaveBeenCalled();
      expect(letterContext.sendLetter).toHaveBeenCalledTimes(2);
      expect(letterContext.sendLetter).toHaveBeenCalledWith(
        expect.objectContaining({
          print: {
            // The one option the send chose; the rest fall back to the defaults.
            deliveryProduct: LetterDeliveryProduct.fast,
            addressPosition: LetterAddressPosition.left,
            printMode: LetterPrintMode.simplex,
            printSpectrum: LetterPrintSpectrum.grayscale,
          },
        })
      );
      expect(prisma.jobs[0].status).toBe('done');
    });

    it('prints each recipient their own login code on the letter', async () => {
      const prisma = fakePrisma({
        ...template('custom'),
        htmlContent: '<p>{{purlCode}}</p>',
      });
      const letterContext = {
        isConfigured: vi.fn(async () => true),
        sendLetter: vi.fn(async () => 'log-1'),
      };

      await makeService(
        prisma,
        { sendMail: vi.fn(), buildMailData: withPurl },
        recipientServiceFor(['u1']),
        letterContext
      ).createJob(
        { mailTemplateId: 'tpl-1', audience, channel: MailChannel.letter },
        'editor-1'
      );
      await settle(prisma);

      expect(withPurl).toHaveBeenCalledWith(
        expect.objectContaining({
          mode: 'send',
          purlOrigin: 'letter',
          // No login link on paper unless the template asks for one.
          mintJwt: false,
          mintPurl: true,
        })
      );
      expect(letterContext.sendLetter).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ purlCode: 'ABCDE-FGHJK' }),
        })
      );
    });

    it('issues no login code for a letter that does not print one', async () => {
      const prisma = fakePrisma({
        ...template('custom'),
        htmlContent: '<p>Hallo {{user_firstName}}</p>',
      });
      const buildMailData = vi.fn(async () => ({}) as never);

      await makeService(
        prisma,
        { sendMail: vi.fn(), buildMailData },
        recipientServiceFor(['u1']),
        {
          isConfigured: vi.fn(async () => true),
          sendLetter: vi.fn(async () => 'log-1'),
        }
      ).createJob(
        { mailTemplateId: 'tpl-1', audience, channel: MailChannel.letter },
        'editor-1'
      );
      await settle(prisma);

      expect(buildMailData).toHaveBeenCalledWith(
        expect.objectContaining({ mode: 'send', mintPurl: false })
      );
    });

    // The words printed are the letter variant's; the template's own content
    // columns are an empty (or stale) pre-variant copy.
    async function letterMintsFor(letterVariant: Record<string, unknown>) {
      const prisma = fakePrisma({
        ...template('custom'),
        htmlContent: '<p>{{purlCode}} {{jwt}}</p>',
      });
      prisma.mailTemplateVariant.findUnique = vi.fn(async ({ where }: any) =>
        where.templateId_channel.channel === MailChannel.letter ?
          {
            subject: '',
            htmlContent: '',
            textContent: null,
            sameAsMail: false,
            letterLayoutId: null,
            letterAppendixId: null,
            ...letterVariant,
            channel: MailChannel.letter,
          }
        : null
      ) as any;
      const buildMailData = vi.fn(async () => ({}) as never);

      await makeService(
        prisma,
        { sendMail: vi.fn(), buildMailData },
        recipientServiceFor(['u1']),
        {
          isConfigured: vi.fn(async () => true),
          sendLetter: vi.fn(async () => 'log-1'),
        }
      ).createJob(
        { mailTemplateId: 'tpl-1', audience, channel: MailChannel.letter },
        'editor-1'
      );
      await settle(prisma);

      return (buildMailData.mock.calls as any[][])[0]?.[0];
    }

    it('prints the login code the letter variant shows', async () => {
      expect(
        await letterMintsFor({ htmlContent: '<p>{{purlCode}}</p>' })
      ).toMatchObject({ mintPurl: true, mintJwt: false });
    });

    it('issues nothing when only the stale template copy shows a login code', async () => {
      expect(
        await letterMintsFor({ htmlContent: '<p>Hallo {{user_firstName}}</p>' })
      ).toMatchObject({ mintPurl: false, mintJwt: false });
    });

    function letterWithDocuments(
      documents: { mail?: Documents; letter?: Documents },
      attachments: { placeholders: Mock }
    ) {
      const prisma = fakePrisma({
        ...template('custom'),
        subject: 'Ihr Vertrag',
        htmlContent: '<p>Hallo {{user_firstName}}</p>',
      });
      prisma.mailTemplateVariant.findMany = withVersions({}, documents)
        .mailTemplateVariant.findMany as any;
      const jwtGenerator = vi.fn(async (userId: string) => `jwt-for-${userId}`);
      const purlFor = vi.fn(async (userId: string) => ({
        purl: `https://example.com/code/${userId}`,
        purlCode: userId,
        purlQr: '<svg/>',
      }));
      const mailContext = new MailContext({
        prisma: {} as PrismaClient,
        mailProvider: {} as any,
        kv: {} as any,
        jwtGenerator,
        purlProvider: { purlFor },
      });
      const mailLog = { upsert: vi.fn() };
      const post = vi.fn(async () => ({ state: LetterState.submitted }));
      const letterContext = new LetterContext({
        prisma: {
          ...prisma,
          mailLog,
          letterLayout: { findFirst: vi.fn(async () => null) },
        } as unknown as PrismaClient,
        letterProvider: {
          id: 'pingen',
          sendLetter: post,
          isConfigured: vi.fn(async () => true),
        } as any,
        pdfRenderer: {
          render: vi.fn(async () => Buffer.from('pdf')),
          isConfigured: vi.fn(async () => true),
        } as any,
        attachmentRenderer: { ...attachments, render: vi.fn(async () => []) },
      });
      const sendLetter = vi.spyOn(letterContext, 'sendLetter');
      const recipientService = {
        ...recipientServiceFor(['u1', 'u2', 'u3', 'u4']),
        loadQueued: vi.fn(
          async (refs: any[]) =>
            new Map(
              refs.map(({ userId }) => [
                `${userId}:`,
                { user: { ...postalUser, id: userId } },
              ])
            )
        ),
      };
      const service = makeService(
        prisma,
        { buildMailData: mailContext.buildMailData.bind(mailContext) },
        recipientService,
        letterContext,
        undefined,
        attachments
      );
      const send = async () => {
        await service.createJob(
          { mailTemplateId: 'tpl-1', audience, channel: MailChannel.letter },
          'editor-1'
        );
        await settle(prisma);
      };

      return {
        send,
        prisma,
        jwtGenerator,
        mailLog,
        post,
        purlFor,
        sendLetter,
      };
    }

    it.each([
      ['jwt', { jwt: 'jwt-for-u1', purl: '' }],
      ['JWT', { jwt: 'jwt-for-u1', purl: '' }],
      ['purl', { jwt: '', purl: 'https://example.com/code/u1' }],
      ['PurlCODE', { jwt: '', purlCode: 'u1' }],
      ['purlqr', { jwt: '', purlQr: '<svg/>' }],
    ])(
      'fills in what only a document printed with the letter shows ({{%s}})',
      async (key, data) => {
        const placeholders = vi.fn(async () => ['user_name', key]);
        const { send, sendLetter } = letterWithDocuments(
          {
            mail: [{ documentId: 'contract' }],
            letter: [{ documentId: 'slip' }],
          },
          { placeholders }
        );

        await send();

        expect(placeholders).toHaveBeenCalledWith(['slip']);
        expect(sendLetter.mock.calls[0][0].data).toMatchObject(data);
      }
    );

    it('issues nothing for a document that shows neither link nor code', async () => {
      const { send, jwtGenerator, purlFor, sendLetter } = letterWithDocuments(
        { letter: [{ documentId: 'slip' }] },
        { placeholders: vi.fn(async () => ['user_name', 'purlx']) }
      );

      await send();

      expect(sendLetter).toHaveBeenCalledTimes(4);
      expect(jwtGenerator).not.toHaveBeenCalled();
      expect(purlFor).not.toHaveBeenCalled();
    });

    it('reads no document for a letter without any', async () => {
      const placeholders = vi.fn(async () => ['purl']);
      const { send, purlFor, sendLetter } = letterWithDocuments(
        { mail: [{ documentId: 'contract' }] },
        { placeholders }
      );

      await send();

      expect(sendLetter).toHaveBeenCalledTimes(4);
      expect(placeholders).not.toHaveBeenCalled();
      expect(purlFor).not.toHaveBeenCalled();
    });

    it('posts no letter whose documents cannot be read, logs why and stops after several', async () => {
      const error = 'Attachment "Vertrag" could not be rendered: fetch failed';
      const { send, prisma, jwtGenerator, mailLog, post, purlFor } =
        letterWithDocuments(
          { letter: [{ documentId: 'slip' }] },
          {
            placeholders: vi.fn(async () => {
              throw new MailAttachmentError(error);
            }),
          }
        );

      await send();

      expect(post).not.toHaveBeenCalled();
      expect(jwtGenerator).not.toHaveBeenCalled();
      expect(purlFor).not.toHaveBeenCalled();
      expect(prisma.entries).toMatchObject([
        { state: 'failed', error },
        { state: 'failed', error },
        { state: 'failed', error },
        { state: 'pending' },
      ]);
      expect(prisma.jobs[0].error).toContain(`rendered: ${error} Continue`);
      expect(mailLog.upsert).toHaveBeenCalledTimes(3);
      expect(mailLog.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: prisma.entries[0].mailLogId },
          create: expect.objectContaining({
            channel: MailChannel.letter,
            state: 'rejected',
            error,
            subject: 'Ihr Vertrag',
            mailProviderID: 'pingen',
            mailSendJob: { connect: { id: prisma.jobs[0].id } },
            addressSnapshot: expect.objectContaining({ city: 'Zürich' }),
          }),
        })
      );
    });

    it('plans and queues a letter send once per person', async () => {
      const prisma = fakePrisma();
      const recipientService = recipientServiceFor(['u1']);

      await makeService(
        prisma,
        { sendMail: vi.fn(async () => undefined) },
        recipientService,
        {
          isConfigured: vi.fn(async () => true),
          sendLetter: vi.fn(async () => 'log-1'),
        }
      ).createJob(
        { mailTemplateId: 'tpl-1', audience, channel: MailChannel.letter },
        'editor-1'
      );
      await settle(prisma);

      expect(recipientService.count).toHaveBeenCalledWith(
        audience,
        MailChannel.letter
      );
      expect(recipientService.resolveSendPage).toHaveBeenCalledWith(
        audience,
        0,
        expect.any(Number),
        MailChannel.letter
      );
    });

    it('skips the people withoutAddressCount counts instead of queuing them to fail', async () => {
      const prisma = fakePrisma();
      const page =
        (ids: string[]) => async (_audience: any, skip: number, take: number) =>
          ids
            .slice(skip, skip + take)
            .map(id => ({ user: { id, email: `${id}@x.ch` } }));
      const recipientService = {
        ...recipientServiceFor(['u1', 'u2', 'u3']),
        resolvePage: vi.fn(page(['u1', 'u2', 'u3'])),
        resolveSendPage: vi.fn(page(['u1', 'u3'])),
      };
      const letterContext = {
        isConfigured: vi.fn(async () => true),
        sendLetter: vi.fn(async () => 'log-1'),
      };

      await makeService(
        prisma,
        { sendMail: vi.fn() },
        recipientService,
        letterContext
      ).createJob(
        { mailTemplateId: 'tpl-1', audience, channel: MailChannel.letter },
        'editor-1'
      );
      await settle(prisma);

      expect(recipientService.resolveSendPage).toHaveBeenCalledWith(
        audience,
        0,
        expect.any(Number),
        MailChannel.letter
      );
      expect(prisma.entries.map((entry: any) => entry.userId)).toEqual([
        'u1',
        'u3',
      ]);
      expect(letterContext.sendLetter).toHaveBeenCalledTimes(2);
      expect(prisma.jobs[0]).toMatchObject({
        status: 'done',
        totalCount: 2,
        sentCount: 2,
        failedCount: 0,
      });
    });

    it('plans a letter job from the start without the people it skips for lack of an address', async () => {
      const prisma = fakePrisma();
      const recipientService = {
        ...recipientServiceFor(['u1', 'u2', 'u3']),
        countWithoutAddress: vi.fn(async () => 1),
      };

      const job = await makeService(
        prisma,
        { sendMail: vi.fn() },
        recipientService,
        {
          isConfigured: vi.fn(async () => true),
          sendLetter: vi.fn(async () => 'log-1'),
        }
      ).createJob(
        { mailTemplateId: 'tpl-1', audience, channel: MailChannel.letter },
        'editor-1'
      );

      expect(job.totalCount).toBe(2);
      expect(recipientService.countWithoutAddress).toHaveBeenCalledWith(
        audience,
        MailChannel.letter
      );

      await settle(prisma);
    });

    it('records a letter that could not be posted and keeps going', async () => {
      const prisma = fakePrisma();
      const recipientService = recipientServiceFor(['u1', 'u2']);
      const letterContext = {
        isConfigured: vi.fn(async () => true),
        sendLetter: vi
          .fn()
          .mockRejectedValueOnce(new Error('no postal address'))
          .mockResolvedValue('log-2'),
      };

      await makeService(
        prisma,
        { sendMail: vi.fn() },
        recipientService,
        letterContext
      ).createJob(
        { mailTemplateId: 'tpl-1', audience, channel: MailChannel.letter },
        'editor-1'
      );
      await settle(prisma);

      expect(prisma.entries.map((entry: any) => entry.state)).toEqual([
        'failed',
        'sent',
      ]);
      expect(prisma.entries[0].error).toBe('no postal address');
    });

    it('refuses a letter send while no letter integration is set up, before anything is queued', async () => {
      const prisma = fakePrisma();
      const recipientService = recipientServiceFor(['u1']);
      const letterContext = {
        isConfigured: vi.fn(async () => false),
        sendLetter: vi.fn(async () => 'log-1'),
      };

      await expect(
        makeService(
          prisma,
          { sendMail: vi.fn() },
          recipientService,
          letterContext
        ).createJob(
          { mailTemplateId: 'tpl-1', audience, channel: MailChannel.letter },
          'editor-1'
        )
      ).rejects.toThrow(
        new BadRequestException('Letters are not set up for this medium.')
      );
      expect(prisma.jobs).toHaveLength(0);
      expect(recipientService.count).not.toHaveBeenCalled();
      expect(letterContext.sendLetter).not.toHaveBeenCalled();
    });

    it('defaults to mail when no channel is chosen', async () => {
      const prisma = fakePrisma();
      const recipientService = recipientServiceFor(['u1']);
      const mailContext = { sendMail: vi.fn(async () => undefined) };
      const letterContext = { sendLetter: vi.fn() };

      await makeService(
        prisma,
        mailContext,
        recipientService,
        letterContext
      ).createJob({ mailTemplateId: 'tpl-1', audience }, 'editor-1');
      await settle(prisma);

      expect(mailContext.sendMail).toHaveBeenCalledTimes(1);
      expect(letterContext.sendLetter).not.toHaveBeenCalled();
    });
  });

  describe('drain', () => {
    it('materialises the queue, sends to everyone once and finishes', async () => {
      const prisma = fakePrisma();
      const recipientService = recipientServiceFor(['u1', 'u2', 'u3']);
      const mailContext = { sendMail: vi.fn(async () => undefined) };
      seedJob(prisma);

      await makeService(prisma, mailContext, recipientService).drain();

      expect(mailContext.sendMail).toHaveBeenCalledTimes(3);
      expect(prisma.entries.map((entry: any) => entry.state)).toEqual([
        'sent',
        'sent',
        'sent',
      ]);
      expect(prisma.jobs[0]).toMatchObject({
        status: 'done',
        sentCount: 3,
        failedCount: 0,
        totalCount: 3,
      });
    });

    it('records the failure on the queue entry and keeps going', async () => {
      const prisma = fakePrisma();
      const recipientService = recipientServiceFor(['u1', 'u2']);
      const mailContext = {
        sendMail: vi
          .fn()
          .mockRejectedValueOnce(new Error('bounced'))
          .mockResolvedValueOnce(undefined),
      };
      seedJob(prisma);

      await makeService(prisma, mailContext, recipientService).drain();

      expect(prisma.entries[0]).toMatchObject({
        state: 'failed',
        error: 'bounced',
      });
      expect(prisma.entries[1]).toMatchObject({ state: 'sent' });
      expect(prisma.jobs[0]).toMatchObject({
        status: 'done',
        sentCount: 1,
        failedCount: 1,
      });
    });

    it('keeps its heartbeat fresh while slow mails go out', async () => {
      // A job is taken for dead after ten minutes without a heartbeat; ten
      // mails that each wait a minute for their attachments are not that.
      const start = new Date('2026-11-13T10:00:00Z').getTime();
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(start);

      try {
        const prisma = fakePrisma();
        const recipientService = recipientServiceFor(['u1', 'u2', 'u3']);
        const heartbeats: number[] = [];
        const mailContext = {
          sendMail: vi.fn(async () => {
            heartbeats.push(prisma.jobs[0].heartbeatAt.getTime());
            vi.setSystemTime(Date.now() + 70_000);
          }),
        };
        seedJob(prisma);

        await makeService(prisma, mailContext, recipientService).drain();

        expect(heartbeats).toEqual([start, start + 70_000, start + 140_000]);
      } finally {
        vi.useRealTimers();
      }
    });

    it('stops when the attachments of several mails in a row cannot be rendered', async () => {
      // Every mail of the job carries the same documents: once they fail a
      // few times in a row, they fail for everyone left.
      const prisma = fakePrisma();
      const recipientService = recipientServiceFor(['u1', 'u2', 'u3', 'u4']);
      const mailContext = {
        sendMail: vi.fn(async () => {
          throw new MailAttachmentError('Gotenberg is down');
        }),
      };
      seedJob(prisma);

      await makeService(prisma, mailContext, recipientService).drain();

      expect(mailContext.sendMail).toHaveBeenCalledTimes(3);
      expect(prisma.entries.map((entry: any) => entry.state)).toEqual([
        'failed',
        'failed',
        'failed',
        'pending',
      ]);
      expect(prisma.jobs[0].status).toBe('failed');
      expect(prisma.jobs[0].error).toMatch(/attachments .* Gotenberg is down/);
    });

    it('goes on through attachment failures with a sent mail in between', async () => {
      const prisma = fakePrisma();
      const recipientService = recipientServiceFor([
        'u1',
        'u2',
        'u3',
        'u4',
        'u5',
      ]);
      const failure = new MailAttachmentError('timeout');
      const mailContext = {
        sendMail: vi
          .fn()
          .mockRejectedValueOnce(failure)
          .mockRejectedValueOnce(failure)
          .mockResolvedValueOnce(undefined)
          .mockRejectedValueOnce(failure)
          .mockRejectedValueOnce(failure),
      };
      seedJob(prisma);

      await makeService(prisma, mailContext, recipientService).drain();

      expect(mailContext.sendMail).toHaveBeenCalledTimes(5);
      expect(prisma.jobs[0].status).toBe('done');
    });

    it('never sends to a recipient a second time when the job runs again', async () => {
      const prisma = fakePrisma();
      const recipientService = recipientServiceFor(['u1', 'u2', 'u3']);
      const mailContext = { sendMail: vi.fn(async () => undefined) };
      const service = makeService(prisma, mailContext, recipientService);
      seedJob(prisma);

      await service.drain();
      // Somebody puts the finished job back into the queue.
      prisma.jobs[0].status = 'queued';
      await service.drain();

      expect(mailContext.sendMail).toHaveBeenCalledTimes(3);
    });

    it('marks the job failed when its template disappears', async () => {
      const prisma = fakePrisma();
      const recipientService = recipientServiceFor(['u1']);
      prisma.mailTemplate.findUnique = vi.fn(async () => null) as any;
      seedJob(prisma);

      await makeService(
        prisma,
        { sendMail: vi.fn() },
        recipientService
      ).drain();

      expect(prisma.jobs[0].status).toBe('failed');
      expect(recipientService.resolveSendPage).not.toHaveBeenCalled();
    });

    it('does not process a job another worker is already running', async () => {
      const prisma = fakePrisma();
      const recipientService = recipientServiceFor(['u1']);
      seedJob(prisma, { status: 'running', heartbeatAt: new Date() });

      await makeService(
        prisma,
        { sendMail: vi.fn() },
        recipientService
      ).drain();

      expect(recipientService.resolveSendPage).not.toHaveBeenCalled();
    });
  });

  describe('interrupted jobs', () => {
    it('continues a job whose worker went away, skipping what was sent', async () => {
      const prisma = fakePrisma();
      const recipientService = recipientServiceFor(['u1', 'u2', 'u3']);
      const mailContext = { sendMail: vi.fn(async () => undefined) };
      seedJob(prisma, {
        status: 'running',
        resolved: true,
        states: ['sent', 'pending', 'pending'],
        heartbeatAt: new Date(Date.now() - 60 * 60 * 1000),
      });

      await makeService(prisma, mailContext, recipientService).drain();

      expect(mailContext.sendMail).toHaveBeenCalledTimes(2);
      expect(prisma.entries.map((entry: any) => entry.state)).toEqual([
        'sent',
        'sent',
        'sent',
      ]);
      expect(prisma.jobs[0]).toMatchObject({ status: 'done', sentCount: 3 });
    });

    it('does not rebuild the queue of a job it continues', async () => {
      const prisma = fakePrisma();
      const recipientService = recipientServiceFor(['u1', 'u2']);
      seedJob(prisma, {
        status: 'running',
        resolved: true,
        states: ['sent', 'pending'],
        heartbeatAt: new Date(Date.now() - 60 * 60 * 1000),
      });

      await makeService(
        prisma,
        { sendMail: vi.fn(async () => undefined) },
        recipientService
      ).drain();

      expect(recipientService.resolveSendPage).not.toHaveBeenCalled();
      expect(prisma.entries).toHaveLength(2);
    });

    it('gives up on a job that keeps dying instead of looping forever', async () => {
      const prisma = fakePrisma();
      const recipientService = recipientServiceFor(['u1']);
      seedJob(prisma, {
        status: 'running',
        resolved: true,
        states: ['pending'],
        heartbeatAt: new Date(Date.now() - 60 * 60 * 1000),
        resumeCount: 5,
      });

      await makeService(
        prisma,
        { sendMail: vi.fn() },
        recipientService
      ).drain();

      expect(prisma.jobs[0].status).toBe('failed');
      expect(prisma.jobs[0].error).toMatch(/interrupted repeatedly/);
    });
  });

  describe('resumeJob', () => {
    const stopped = (prisma: any) =>
      seedJob(prisma, {
        status: 'cancelled',
        resolved: true,
        states: ['sent', 'failed', 'pending'],
      });

    it('sends only what was never attempted', async () => {
      const prisma = fakePrisma();
      const recipientService = recipientServiceFor(['u1', 'u2', 'u3']);
      const mailContext = { sendMail: vi.fn(async () => undefined) };
      const job = stopped(prisma);

      await makeService(prisma, mailContext, recipientService).resumeJob(
        job.id
      );
      await settle(prisma);

      expect(mailContext.sendMail).toHaveBeenCalledTimes(1);
      expect(prisma.entries.map((entry: any) => entry.state)).toEqual([
        'sent',
        'failed',
        'sent',
      ]);
    });

    it('retries the failed ones when asked to', async () => {
      const prisma = fakePrisma();
      const recipientService = recipientServiceFor(['u1', 'u2', 'u3']);
      const mailContext = { sendMail: vi.fn(async () => undefined) };
      const job = stopped(prisma);

      await makeService(prisma, mailContext, recipientService).resumeJob(
        job.id,
        true
      );
      await settle(prisma);

      expect(mailContext.sendMail).toHaveBeenCalledTimes(2);
      expect(prisma.entries.every((entry: any) => entry.state === 'sent')).toBe(
        true
      );
    });

    it('refuses to resume a job that is still running', async () => {
      const prisma = fakePrisma();
      const job = seedJob(prisma, { status: 'running', resolved: true });

      await expect(
        makeService(prisma, undefined, recipientServiceFor([])).resumeJob(
          job.id
        )
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('cancelJob', () => {
    it('stops the job and leaves the rest of the queue open', async () => {
      const prisma = fakePrisma();
      const recipientService = recipientServiceFor(['u1', 'u2', 'u3']);
      seedJob(prisma);

      const service: MailSendJobService = makeService(
        prisma,
        {
          // Cancelled while the first mail is in flight.
          sendMail: vi.fn(async () => {
            if (prisma.jobs[0].status === 'running') {
              await service.cancelJob(prisma.jobs[0].id);
            }
          }),
        },
        recipientService
      );

      await service.drain();

      expect(prisma.jobs[0].status).toBe('cancelled');
      expect(
        prisma.entries.filter((entry: any) => entry.state === 'pending').length
      ).toBeGreaterThan(0);
    });

    it('refuses to cancel a job that already finished', async () => {
      const prisma = fakePrisma();
      const job = seedJob(prisma, { status: 'done', resolved: true });

      await expect(
        makeService(prisma, undefined, recipientServiceFor([])).cancelJob(
          job.id
        )
      ).rejects.toThrow(BadRequestException);
    });
  });
});

describe('MailSendJobService.previewForAudience as letter', () => {
  it("previews the letter's own pages with the chosen print mode", async () => {
    const user = {
      id: 'u1',
      email: 'jane@example.com',
      firstName: 'Jane',
      name: 'Doe',
      address: {
        company: null,
        streetAddress: 'Musterstrasse',
        streetAddressNumber: '7',
        streetAddress2: null,
        streetAddress2Number: null,
        zipCode: '8000',
        city: 'Zürich',
        country: 'CH',
      },
    };
    const prisma = {
      mailTemplate: { findUnique: vi.fn(async () => template('custom')) },
      mailTemplateVariant: {
        findUnique: vi.fn(async () => ({
          channel: MailChannel.letter,
          subject: 'Rechnung',
          htmlContent: '<p>Hallo</p>',
        })),
        findMany: vi.fn(async () => [
          {
            channel: MailChannel.letter,
            sameAsMail: false,
            ownAttachments: false,
            attachments: [{ documentId: 'qr-bill' }],
          },
        ]),
      },
    };
    const renderLetter = vi.fn(async () => Buffer.from('%PDF-1.4 letter'));
    const service = makeService(
      prisma,
      {},
      { resolvePage: vi.fn(async () => [{ user }]) },
      { renderLetter, resolveLayout: vi.fn(async () => null) }
    );

    await service.previewForAudience({
      mailTemplateId: 'tpl-1',
      audience: { base: 'allUsers' } as any,
      channel: MailChannel.letter,
      print: { printMode: LetterPrintMode.duplex } as any,
    });

    expect(renderLetter).toHaveBeenCalledWith(
      expect.objectContaining({
        template: {
          htmlContent: '<p>Hallo</p>',
          attachmentIds: ['qr-bill'],
        },
        printMode: LetterPrintMode.duplex,
      })
    );
    expect(prisma.mailTemplateVariant.findUnique).toHaveBeenCalledWith({
      where: {
        templateId_channel: {
          templateId: 'tpl-1',
          channel: MailChannel.letter,
        },
      },
    });
  });

  it("prints the letter's documents in the preview, not the email's", async () => {
    const prisma = withVersions(
      { ...template('custom'), htmlContent: '<p>Hallo</p>' },
      {
        mail: [{ documentId: 'flyer' }],
        letter: [{ documentId: 'contract' }],
      }
    );
    const renderLetter = vi.fn(async () => Buffer.from('%PDF-1.4 letter'));
    const service = makeService(
      prisma,
      {},
      {
        resolvePage: vi.fn(async () => [
          {
            user: {
              id: 'u1',
              firstName: 'Jane',
              name: 'Doe',
              address: {
                streetAddress: 'Musterstrasse',
                streetAddressNumber: '7',
                zipCode: '8000',
                city: 'Zürich',
                country: 'CH',
              },
            },
          },
        ]),
      },
      { renderLetter, resolveLayout: vi.fn(async () => null) }
    );

    const preview = await service.previewForAudience({
      mailTemplateId: 'tpl-1',
      audience: { base: 'allUsers' } as any,
      channel: MailChannel.letter,
    });

    // The letter prints them inside its pdf, not beside it.
    expect(preview.attachments).toEqual([]);
    expect(prisma.mailTemplateVariant.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { templateId: 'tpl-1' },
        select: expect.objectContaining({
          attachments: {
            select: { documentId: true },
            orderBy: { position: 'asc' },
          },
        }),
      })
    );
    expect(renderLetter).toHaveBeenCalledWith(
      expect.objectContaining({
        template: expect.objectContaining({ attachmentIds: ['contract'] }),
      })
    );
  });
});

describe('MailSendJobService.previewForAudience by mail', () => {
  const user = { id: 'u1', email: 'jane@example.com', firstName: 'Jane' };
  const audience: MailAudienceInput = { base: MailRecipientBase.allUsers };

  const prismaWith = (attachments: Documents) =>
    withVersions(
      {
        ...template('custom'),
        subject: 'Ihr Vertrag',
        htmlContent: '<p>Hallo {{user_firstName}}</p>',
        textContent: null,
      },
      // What the letter prints after its pages is none of the email's.
      { mail: attachments, letter: [{ documentId: 'slip' }] }
    );

  const preview = (
    prisma: ReturnType<typeof prismaWith>,
    attachments: { render: Mock }
  ) =>
    makeService(
      prisma,
      { jwtGenerator: vi.fn(async () => 'jwt-1') },
      { resolvePage: vi.fn(async () => [{ user }]) },
      undefined,
      undefined,
      { placeholders: vi.fn(), ...attachments }
    ).previewForAudience({ mailTemplateId: 'tpl-1', audience });

  it('renders the attachments for the recipient, as the mail carries them', async () => {
    const render = vi.fn(async () => [
      {
        filename: 'Vertrag.pdf',
        contentType: 'application/pdf',
        content: Buffer.from('%PDF-contract'),
      },
      {
        filename: 'AGB.pdf',
        contentType: 'application/pdf',
        content: Buffer.from('%PDF-terms'),
      },
    ]);

    const result = await preview(
      prismaWith([{ documentId: 'contract' }, { documentId: 'terms' }]),
      { render }
    );

    expect(render).toHaveBeenCalledWith(
      ['contract', 'terms'],
      // The same data the preview renders the mail with.
      expect.objectContaining({ user, optional: {} })
    );
    expect(result.html).toContain('Hallo Jane');
    expect(result.attachments).toEqual([
      {
        filename: 'Vertrag.pdf',
        pdf: Buffer.from('%PDF-contract').toString('base64'),
      },
      {
        filename: 'AGB.pdf',
        pdf: Buffer.from('%PDF-terms').toString('base64'),
      },
    ]);
  });

  it('renders nothing for a template without attachments', async () => {
    const render = vi.fn(async () => []);

    const result = await preview(prismaWith([]), { render });

    expect(render).not.toHaveBeenCalled();
    expect(result.attachments).toEqual([]);
  });

  // The send would fail for this recipient too, so the preview says why
  // before anything goes out.
  it('fails like the send when an attachment cannot be rendered', async () => {
    const render = vi
      .fn()
      .mockRejectedValue(
        new Error('Attachment "Vertrag" could not be rendered: timeout')
      );

    await expect(
      preview(prismaWith([{ documentId: 'contract' }]), { render })
    ).rejects.toThrow('Attachment "Vertrag" could not be rendered: timeout');
  });
});

describe('MailSendJobService.missingPlaceholders', () => {
  const prisma = withVersions(
    {
      ...template('custom'),
      subject: 'Hallo {{user_firstName}}',
      htmlContent: '<p>{{optional_does_not_exist}}</p>',
      textContent: null,
    },
    { mail: [{ documentId: 'contract' }], letter: [{ documentId: 'slip' }] }
  );

  it('warns about the placeholders of the attachments too', async () => {
    const attachments = {
      placeholders: vi.fn(async () => [
        'user_firstName',
        'optional_subscription_memberPlan_name',
      ]),
    };
    const service = makeService(
      prisma,
      {},
      {},
      undefined,
      undefined,
      attachments
    );

    expect(await service.missingPlaceholders('tpl-1', false)).toEqual([
      'optional_does_not_exist',
      'optional_subscription_memberPlan_name',
    ]);
    expect(attachments.placeholders).toHaveBeenCalledWith(['contract']);
  });

  it('reads the documents of the version that is about to go out', async () => {
    const attachments = { placeholders: vi.fn(async () => []) };
    const service = makeService(
      prisma,
      {},
      {},
      undefined,
      undefined,
      attachments
    );

    await service.missingPlaceholders('tpl-1', false, MailChannel.letter);

    expect(attachments.placeholders).toHaveBeenCalledWith(['slip']);
  });

  it('still warns about the template when an attachment cannot be read', async () => {
    const service = makeService(prisma, {}, {}, undefined, undefined, {
      placeholders: vi.fn().mockRejectedValue(new Error('media is down')),
    });

    expect(await service.missingPlaceholders('tpl-1', false)).toEqual([
      'optional_does_not_exist',
    ]);
  });
});

// The channel is an argument, so the guard decorator cannot see it: the
// service refuses letters itself while the feature is off.
describe('letter channel behind the paper-letters feature', () => {
  const audience = { base: MailRecipientBase.allUsers } as any;
  const featureOff = { isEnabled: vi.fn(async () => false) };

  it('refuses to create a letter job while the feature is off', async () => {
    const service = makeService({}, {}, {}, undefined, featureOff);

    await expect(
      service.createJob(
        { mailTemplateId: 'tpl-1', audience, channel: MailChannel.letter },
        'editor-1'
      )
    ).rejects.toThrow(ForbiddenException);
    expect(featureOff.isEnabled).toHaveBeenCalledWith('paper-letters');
  });

  it('refuses a letter preview while the feature is off', async () => {
    const service = makeService({}, {}, {}, undefined, featureOff);

    await expect(
      service.previewForAudience({
        mailTemplateId: 'tpl-1',
        audience,
        channel: MailChannel.letter,
      })
    ).rejects.toThrow(ForbiddenException);
  });

  it('still creates mail jobs', async () => {
    const service = makeService(
      fakePrisma(),
      {},
      { count: vi.fn(async () => 0) },
      undefined,
      featureOff
    );

    await expect(
      service.createJob({ mailTemplateId: 'tpl-1', audience }, 'editor-1')
    ).resolves.toMatchObject({ channel: MailChannel.mail });
  });
});

// A template is written per channel: a send needs the version of its channel.
describe('sending a template on a channel it is not written for', () => {
  const audience = { base: MailRecipientBase.allUsers } as any;
  const recipientService = { count: vi.fn(async () => 3) };

  it('refuses a letter job for a template without a letter version', async () => {
    const prisma = fakePrisma(template('custom'), [MailChannel.mail]);

    await expect(
      makeService(prisma, undefined, recipientService).createJob(
        { mailTemplateId: 'tpl-1', audience, channel: MailChannel.letter },
        'editor-1'
      )
    ).rejects.toThrow(BadRequestException);
    expect(prisma.jobs).toHaveLength(0);
  });

  it('refuses a mail job for a template written as a letter only', async () => {
    const prisma = fakePrisma(template('custom'), [MailChannel.letter]);

    await expect(
      makeService(prisma, undefined, recipientService).createJob(
        { mailTemplateId: 'tpl-1', audience },
        'editor-1'
      )
    ).rejects.toThrow(BadRequestException);
    expect(prisma.jobs).toHaveLength(0);
  });

  it('refuses to mail a single user a template written as a letter only', async () => {
    const prisma = fakePrisma(template('custom'), [MailChannel.letter]);
    const mailContext = { sendMail: vi.fn() };

    await expect(
      makeService(prisma, mailContext).sendToUser('tpl-1', 'u1', 'editor-1')
    ).rejects.toThrow(BadRequestException);
    expect(mailContext.sendMail).not.toHaveBeenCalled();
    expect(prisma.jobs).toHaveLength(0);
  });

  it('refuses to preview a channel the template is not written for', async () => {
    const prisma = fakePrisma(template('custom'), [MailChannel.mail]);

    await expect(
      makeService(prisma).previewForAudience({
        mailTemplateId: 'tpl-1',
        audience,
        channel: MailChannel.letter,
      })
    ).rejects.toThrow(BadRequestException);
  });

  it('checks the placeholders of the version that is about to go out', async () => {
    const prisma = fakePrisma({
      ...template('custom'),
      htmlContent: '<p>{{optional_subscription_memberPlan_name}}</p>',
    });

    await expect(
      makeService(prisma).missingPlaceholders(
        'tpl-1',
        false,
        MailChannel.letter
      )
    ).resolves.toEqual(['optional_subscription_memberPlan_name']);
    expect(prisma.mailTemplateVariant.findUnique).toHaveBeenCalledWith({
      where: {
        templateId_channel: {
          templateId: 'tpl-1',
          channel: MailChannel.letter,
        },
      },
    });
  });
});
