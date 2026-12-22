import { PrismaClient, User } from '@prisma/client';
import { MailContext } from './mail-context';
import { mailLogType } from './mail.controller';
import {
  EMPTY_PURL_DATA,
  PurlData,
  SAMPLE_JWT,
  SAMPLE_PURL_DATA,
} from './mail-data';
import {
  MailAttachment,
  MailAttachmentError,
  MailAttachmentRenderer,
} from './mail-attachment';
import {
  MailProviderError,
  MailProviderRecipientError,
  MailProviderTransientError,
} from './mail-provider/mail-provider.interface';

const createContext = (prisma: unknown) =>
  new MailContext({
    prisma: prisma as PrismaClient,
    mailProvider: {} as any,
    kv: {} as any,
    jwtGenerator: async () => '',
  });

const createPrismaMock = () => ({
  subscriptionInterval: {
    findMany: vi.fn((_args?: Record<string, unknown>) => [
      { mailTemplateId: 'renewal-success' },
      { mailTemplateId: null },
    ]),
  },
  userFlowMail: {
    findMany: vi.fn((_args?: Record<string, unknown>) => [
      { mailTemplateId: 'login-link' },
      { mailTemplateId: null },
    ]),
  },
  giftCodeOffer: {
    findMany: vi.fn((_args?: Record<string, unknown>) => [
      { purchaseMailTemplateId: 'gift-bought', redemptionMailTemplateId: null },
      {
        purchaseMailTemplateId: null,
        redemptionMailTemplateId: 'gift-redeemed',
        orderMailTemplateId: 'gift-ordered',
      },
    ]),
  },
});

describe('MailContext', () => {
  describe('getUsedTemplateIdentifiers', () => {
    it('includes templates from subscription intervals, user flow mails and gift code offers', async () => {
      const prismaMock = createPrismaMock();

      const result =
        await createContext(prismaMock).getUsedTemplateIdentifiers();

      expect(result).toEqual([
        'renewal-success',
        'login-link',
        'gift-bought',
        'gift-redeemed',
        'gift-ordered',
      ]);
    });

    // Only the template id is ever read here. Joining the template in pulled
    // every `htmlContent`/`textContent` blob across for nothing.
    it('reads only the template id, without joining the template', async () => {
      const prismaMock = createPrismaMock();

      await createContext(prismaMock).getUsedTemplateIdentifiers();

      for (const { findMany } of [
        prismaMock.subscriptionInterval,
        prismaMock.userFlowMail,
      ]) {
        const args = findMany.mock.calls[0]?.[0];

        expect(args).toBeDefined();
        expect(args).toHaveProperty('select', { mailTemplateId: true });
        expect(args).not.toHaveProperty('include');
      }

      expect(prismaMock.giftCodeOffer.findMany.mock.calls[0]?.[0]).toEqual({
        select: {
          purchaseMailTemplateId: true,
          redemptionMailTemplateId: true,
          orderMailTemplateId: true,
        },
      });
    });
  });

  describe('buildMailData', () => {
    it('keeps the login link (jwt) while personal login codes are switched off', async () => {
      const context = new MailContext({
        prisma: {} as PrismaClient,
        mailProvider: {} as any,
        kv: {} as any,
        jwtGenerator: async userId => `jwt-for-${userId}`,
        // What the login code service hands out while the medium has them off.
        purlProvider: {
          purlFor: async () => EMPTY_PURL_DATA,
          samplePurl: async () => EMPTY_PURL_DATA,
        },
      });

      const data = await context.buildMailData({
        recipient: { id: 'user-1' },
        optionalData: {},
        mode: 'send',
      });

      expect(data.jwt).toBe('jwt-for-user-1');
      expect(data.purlCode).toBe('');
    });

    it('issues no login code for a mail that does not show one', async () => {
      const purlFor = vi.fn();
      const context = new MailContext({
        prisma: {} as PrismaClient,
        mailProvider: {} as any,
        kv: {} as any,
        jwtGenerator: async () => '',
        purlProvider: { purlFor, samplePurl: vi.fn() },
      });

      const data = await context.buildMailData({
        recipient: { id: 'user-1' },
        optionalData: {},
        mode: 'send',
        mintPurl: false,
      });

      expect(purlFor).not.toHaveBeenCalled();
      expect(data.purlCode).toBe('');
      expect(data.purlQr).toBe('');
    });

    const withJwt = () => {
      const jwtGenerator = vi.fn(async (userId: string) => `jwt-for-${userId}`);

      return {
        jwtGenerator,
        context: new MailContext({
          prisma: {} as PrismaClient,
          mailProvider: {} as any,
          kv: {} as any,
          jwtGenerator,
          purlProvider: {
            purlFor: async () => EMPTY_PURL_DATA,
            samplePurl: async () => EMPTY_PURL_DATA,
          },
        }),
      };
    };

    it.each([
      ['by default', {}],
      ['when told to mint one', { mintJwt: true }],
      ['when told to mint none', { mintJwt: false }],
      ['when handed a real one', { jwtOverride: 'real-token' }],
    ])('shows a sample login token in a preview %s', async (_, options) => {
      const { context, jwtGenerator } = withJwt();

      const data = await context.buildMailData({
        recipient: { id: 'admin-1' },
        optionalData: {},
        mode: 'preview',
        ...options,
      });

      expect(data.jwt).toBe(SAMPLE_JWT);
      expect(data.jwt).toBeTruthy();
      expect(jwtGenerator).not.toHaveBeenCalled();
    });

    it.each([
      ['the recipient’s token', {}, 'jwt-for-user-1'],
      ['no token when told to mint none', { mintJwt: false }, ''],
      ['the token it is handed', { jwtOverride: 'reset-token' }, 'reset-token'],
      [
        'the token it is handed, also when told to mint none',
        { jwtOverride: 'reset-token', mintJwt: false },
        'reset-token',
      ],
    ])('sends %s', async (_, options, jwt) => {
      const { context } = withJwt();

      const data = await context.buildMailData({
        recipient: { id: 'user-1' },
        optionalData: {},
        mode: 'send',
        ...options,
      });

      expect(data.jwt).toBe(jwt);
    });

    describe('for a preview', () => {
      const tenantSample: PurlData = {
        purlCode: 'ABCDE-FGHJK',
        purlQr: '<svg/>',
      };

      it("shows the provider's sample code, and issues no code", async () => {
        const purlFor = vi.fn();
        const context = new MailContext({
          prisma: {} as PrismaClient,
          mailProvider: {} as any,
          kv: {} as any,
          jwtGenerator: async () => '',
          purlProvider: { purlFor, samplePurl: async () => tenantSample },
        });

        const data = await context.buildMailData({
          recipient: { id: 'user-1' },
          optionalData: {},
          mode: 'preview',
        });

        expect(data).toMatchObject(tenantSample);
        expect(data).not.toHaveProperty('purl');
        expect(await context.samplePurlData()).toEqual(tenantSample);
        expect(purlFor).not.toHaveBeenCalled();
      });

      it('falls back to a neutral sample where nothing provides login codes', async () => {
        const context = createContext({});

        const data = await context.buildMailData({
          recipient: { id: 'user-1' },
          optionalData: {},
          mode: 'preview',
        });

        expect(data).toMatchObject(SAMPLE_PURL_DATA);
      });
    });
  });

  describe('attachments', () => {
    const pdf = (name: string): MailAttachment => ({
      filename: `${name}.pdf`,
      contentType: 'application/pdf',
      content: Buffer.from(`%PDF-${name}`),
    });

    const data = { user: { firstName: 'Jane' } };

    const renderPdfs = () => vi.fn(async (ids: string[]) => ids.map(pdf));

    function setup({
      attachments = [] as string[],
      renderer = { render: renderPdfs() } as Pick<
        MailAttachmentRenderer,
        'render'
      > | null,
    } = {}) {
      const sendMail = vi.fn().mockResolvedValue({ providerMessageID: 'm-1' });
      // The words and the attachments are the email version's.
      const variant = {
        id: 'variant-1',
        templateId: 'template-1',
        channel: 'mail',
        subject: 'Hallo {{user_firstName}}',
        htmlContent: '<p>Hallo {{user_firstName}}</p>',
        textContent: null,
      };
      const findMany = vi.fn().mockResolvedValue([
        {
          channel: 'mail',
          sameAsMail: false,
          ownAttachments: false,
          attachments: attachments.map(documentId => ({ documentId })),
        },
        // A letter's own pages are no business of the email.
        {
          channel: 'letter',
          sameAsMail: false,
          ownAttachments: false,
          attachments: [{ documentId: 'slip' }],
        },
      ]);

      const context = new MailContext({
        prisma: {
          mailTemplateVariant: {
            findUnique: vi.fn(async () => variant),
            findMany,
          },
        } as unknown as PrismaClient,
        mailProvider: { id: 'smtp', sendMail } as any,
        kv: {
          getOrLoadNs: vi.fn().mockResolvedValue({ fromAddress: 'a@b.ch' }),
        } as any,
        jwtGenerator: async () => '',
        attachmentRenderer:
          renderer ? { placeholders: vi.fn(), ...renderer } : undefined,
      });

      return { context, sendMail, findMany };
    }

    const send = (context: MailContext) =>
      context.sendComposedMail({
        mailTemplateId: 'template-1',
        recipient: 'jane@example.com',
        mailLogID: 'log-1',
        data,
      });

    it('attaches the documents of the template, filled in with the mail data', async () => {
      const render = renderPdfs();
      const { context, sendMail } = setup({
        attachments: ['contract', 'terms'],
        renderer: { render },
      });

      await send(context);

      expect(render).toHaveBeenCalledWith(['contract', 'terms'], data);
      expect(sendMail).toHaveBeenCalledWith(
        expect.objectContaining({
          subject: 'Hallo Jane',
          attachments: [pdf('contract'), pdf('terms')],
        })
      );
    });

    it('reads the attachments in the order they were put on the version', async () => {
      const { context, findMany } = setup();

      await send(context);

      expect(findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { templateId: 'template-1' },
          select: expect.objectContaining({
            attachments: {
              select: { documentId: true },
              orderBy: { position: 'asc' },
            },
          }),
        })
      );
    });

    it("leaves the letter's own pages out of the email", async () => {
      const { context, sendMail } = setup({ attachments: ['contract'] });

      await send(context);

      expect(sendMail).toHaveBeenCalledWith(
        expect.objectContaining({ attachments: [pdf('contract')] })
      );
    });

    it('sends a template without attachments as before', async () => {
      const render = renderPdfs();
      const { context, sendMail } = setup({ renderer: { render } });

      await send(context);

      expect(render).not.toHaveBeenCalled();
      expect(sendMail.mock.calls[0][0]).not.toHaveProperty('attachments');
    });

    it('does not send the mail when an attachment cannot be rendered', async () => {
      const { context, sendMail } = setup({
        attachments: ['contract'],
        renderer: {
          render: vi.fn().mockRejectedValue(new Error('Gotenberg is down')),
        },
      });

      const error = await send(context).catch(e => e);

      // Its own kind, so a nightly run can skip this mail and go on.
      expect(error).toBeInstanceOf(MailAttachmentError);
      expect(error.message).toBe('Gotenberg is down');
      expect(sendMail).not.toHaveBeenCalled();
    });

    it('leaves the attachments out of a mail sent without them', async () => {
      // Login and password mails must never wait for a document conversion.
      const render = renderPdfs();
      const { context, sendMail } = setup({
        attachments: ['contract'],
        renderer: { render },
      });

      await context.sendComposedMail({
        mailTemplateId: 'template-1',
        recipient: 'jane@example.com',
        mailLogID: 'log-1',
        data,
        withAttachments: false,
      });

      expect(render).not.toHaveBeenCalled();
      expect(sendMail.mock.calls[0][0]).not.toHaveProperty('attachments');
    });

    it("appends the caller's files after the template's documents", async () => {
      const { context, sendMail } = setup({ attachments: ['contract'] });

      await context.sendComposedMail({
        mailTemplateId: 'template-1',
        recipient: 'jane@example.com',
        mailLogID: 'log-1',
        data,
        attachments: [pdf('invoice')],
      });

      expect(sendMail.mock.calls[0][0].attachments).toEqual([
        pdf('contract'),
        pdf('invoice'),
      ]);
    });

    it("sends the caller's files without needing a renderer", async () => {
      // The provider's invoice pdf is ready-made; nothing has to be converted.
      const { context, sendMail } = setup({ renderer: null });

      await context.sendComposedMail({
        mailTemplateId: 'template-1',
        recipient: 'jane@example.com',
        mailLogID: 'log-1',
        data,
        attachments: [pdf('invoice')],
      });

      expect(sendMail.mock.calls[0][0].attachments).toEqual([pdf('invoice')]);
    });

    it('does not send attachments it has no renderer for', async () => {
      const { context, sendMail } = setup({
        attachments: ['contract'],
        renderer: null,
      });

      await expect(send(context)).rejects.toBeInstanceOf(MailAttachmentError);
      expect(sendMail).not.toHaveBeenCalled();
    });

    it('attaches the documents of a draft to its test mail', async () => {
      const render = renderPdfs();
      const { context, sendMail } = setup({ renderer: { render } });

      await context.sendComposedContent({
        content: { subject: 'Test', htmlContent: '<p>Test</p>' },
        attachmentIds: ['contract'],
        recipient: 'editor@example.com',
        mailLogID: 'log-1',
        data,
      });

      expect(render).toHaveBeenCalledWith(['contract'], data);
      expect(sendMail).toHaveBeenCalledWith(
        expect.objectContaining({ attachments: [pdf('contract')] })
      );
    });
  });

  describe('a mail provider that fails for a moment', () => {
    const setup = (sendMail: ReturnType<typeof vi.fn>) =>
      new MailContext({
        prisma: {
          mailTemplateVariant: {
            findMany: vi.fn().mockResolvedValue([]),
            findUnique: vi.fn().mockResolvedValue({
              id: 'variant-1',
              templateId: 'template-1',
              channel: 'mail',
              subject: 'Rechnung',
              htmlContent: '<p>Rechnung</p>',
              textContent: null,
            }),
          },
        } as unknown as PrismaClient,
        mailProvider: { id: 'mandrill', sendMail } as any,
        kv: { getOrLoadNs: vi.fn().mockResolvedValue({}) } as any,
        jwtGenerator: async () => '',
        sendRetryDelaysMs: [0, 0, 0],
      });

    const send = (context: MailContext, retryTransient = true) =>
      context.sendComposedMail({
        mailTemplateId: 'template-1',
        recipient: 'jane@example.com',
        mailLogID: 'log-1',
        data: {},
        retryTransient,
      });

    it('sends only once when someone is waiting for the mail (login link, password reset)', async () => {
      const sendMail = vi
        .fn()
        .mockRejectedValue(new MailProviderTransientError('503'));

      await expect(send(setup(sendMail), false)).rejects.toThrow('503');
      expect(sendMail).toHaveBeenCalledTimes(1);
    });

    it('tries again, so one hiccup does not stop a whole renewal run', async () => {
      const sendMail = vi
        .fn()
        .mockRejectedValueOnce(new MailProviderTransientError('503'))
        .mockResolvedValue({ providerMessageID: 'm-1' });

      await expect(send(setup(sendMail))).resolves.toEqual({
        subject: 'Rechnung',
        providerMessageID: 'm-1',
      });
      expect(sendMail).toHaveBeenCalledTimes(2);
    });

    it("gives up after three more attempts with the provider's error", async () => {
      const sendMail = vi
        .fn()
        .mockRejectedValue(new MailProviderTransientError('Mandrill down'));

      await expect(send(setup(sendMail))).rejects.toThrow('Mandrill down');
      expect(sendMail).toHaveBeenCalledTimes(4);
    });

    it.each([
      ['a refused recipient', new MailProviderRecipientError('hard-bounce')],
      ['a provider error that is not temporary', new MailProviderError('401')],
      ['an unknown error', new Error('boom')],
    ])('does not try again after %s', async (_, error) => {
      const sendMail = vi.fn().mockRejectedValue(error);

      await expect(send(setup(sendMail))).rejects.toBe(error);
      expect(sendMail).toHaveBeenCalledTimes(1);
    });
  });
});

describe('MailContext.sendComposedMail', () => {
  const setup = (variant: Record<string, unknown> | null) => {
    const sendMail = vi.fn(async () => ({ providerMessageID: 'msg-1' }));
    const prisma = {
      mailTemplateVariant: {
        findUnique: vi.fn(async () => variant),
        findMany: vi.fn(async () => []),
      },
      mailLog: { create: vi.fn(async () => ({})) },
      userAddress: { findUnique: vi.fn(async () => null) },
    };
    const context = new MailContext({
      prisma: prisma as unknown as PrismaClient,
      mailProvider: { id: 'mailgun', sendMail } as any,
      kv: {
        getOrLoadNs: vi.fn(async (namespace: string) =>
          namespace === 'placeholder-email' ? [] : null
        ),
      } as any,
      jwtGenerator: async userId => `login-token-of-${userId}`,
    });

    return { context, prisma, sendMail };
  };

  const props = {
    mailTemplateId: 'template-1',
    recipient: 'jane@example.com',
    data: { user: { firstName: 'Jane' } },
    mailLogID: 'log-1',
  };

  it('sends what the template says by email', async () => {
    const { context, prisma, sendMail } = setup({
      subject: 'Hello {{user_firstName}}',
      htmlContent: '<p>Hi {{user_firstName}}</p>',
      textContent: null,
    });

    await expect(context.sendComposedMail(props)).resolves.toEqual({
      subject: 'Hello Jane',
      providerMessageID: 'msg-1',
    });
    expect(prisma.mailTemplateVariant.findUnique).toHaveBeenCalledWith({
      where: {
        templateId_channel: { templateId: 'template-1', channel: 'mail' },
      },
    });
    expect(sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        subject: 'Hello Jane',
        messageHtml: expect.stringContaining('Hi Jane'),
      })
    );
  });

  it.each([
    ['login token', {}, 'login-token-of-admin-1'],
    ['password reset token', { jwtOverride: 'reset-token' }, 'reset-token'],
  ])(
    'sends the real %s in a subject but logs a sample',
    async (_, options, token) => {
      const { context, prisma, sendMail } = setup({
        subject: 'Hi {{user_firstName}} {{JWT}}',
        htmlContent: '<a href="https://example.com?jwt={{jwt}}">Login</a>',
        textContent: null,
      });

      await context.sendMail({
        mailTemplateId: 'template-1',
        recipient: {
          id: 'admin-1',
          email: 'admin@example.com',
          firstName: 'Jane',
        } as User,
        optionalData: {},
        mailType: mailLogType.UserFlow,
        ...options,
      });

      expect(sendMail).toHaveBeenCalledWith(
        expect.objectContaining({
          subject: `Hi Jane ${token}`,
          messageHtml: expect.stringContaining(`jwt=${token}`),
        })
      );
      expect(prisma.mailLog.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ subject: `Hi Jane ${SAMPLE_JWT}` }),
      });
    }
  );

  it('sends the real login code in a subject but logs a sample', async () => {
    const { context, sendMail } = setup({
      subject: 'Code {{purlCode}}',
      htmlContent: '<p>{{purlCode}}</p>',
      textContent: null,
    });

    await expect(
      context.sendComposedMail({
        ...props,
        data: {
          ...props.data,
          purlCode: 'REAL-CODE',
          purlQr: '<svg/>',
        },
      })
    ).resolves.toMatchObject({
      subject: `Code ${SAMPLE_PURL_DATA.purlCode}`,
    });
    expect(sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        subject: 'Code REAL-CODE',
      })
    );
  });

  it('logs no login code where the mail had none', async () => {
    const { context } = setup({
      subject: 'Code: {{purlCode}}',
      htmlContent: '<p>Hi</p>',
      textContent: null,
    });

    await expect(
      context.sendComposedMail({
        ...props,
        data: { ...props.data, ...EMPTY_PURL_DATA },
      })
    ).resolves.toMatchObject({ subject: expect.not.stringMatching(/\w{4}-/) });
  });

  it('refuses a template that was only written as a letter', async () => {
    const { context, sendMail } = setup(null);

    await expect(context.sendComposedMail(props)).rejects.toThrow(
      'MailTemplate <template-1> has no mail version!'
    );
    expect(sendMail).not.toHaveBeenCalled();
  });
});
