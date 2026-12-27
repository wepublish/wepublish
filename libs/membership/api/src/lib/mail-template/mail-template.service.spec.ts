import { omit } from 'ramda';
import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { MailContext, SAMPLE_JWT, SAMPLE_PURL_DATA } from '@wepublish/mail/api';
import {
  DocumentAttachmentRenderer,
  DOCX_MIME_TYPE,
  LetterContext,
  MAX_ATTACHMENT_BYTES,
  MAX_TEMPLATE_ATTACHMENTS,
  PDF_MIME_TYPE,
} from '@wepublish/letter/api';
import { MailChannel, MailTemplateContext, PrismaClient } from '@prisma/client';
import { FeaturesService } from '@wepublish/features/api';
import { MailTemplateService } from './mail-template.service';
import { version } from 'uuid';

const makeService = (
  prisma: any,
  mailContext: any = {},
  letterContext: any = {},
  features: any = { isEnabled: vi.fn(async () => true) },
  attachments: any = {
    isAvailable: vi.fn(async () => true),
    canConvert: vi.fn(async () => true),
  }
) =>
  new MailTemplateService(
    prisma as PrismaClient,
    {
      // What a mail context without a login code provider shows in a preview.
      samplePurlData: async () => SAMPLE_PURL_DATA,
      ...mailContext,
    } as unknown as MailContext,
    letterContext as unknown as LetterContext,
    features as unknown as FeaturesService,
    attachments as DocumentAttachmentRenderer
  );

const mailVersion = {
  channel: MailChannel.mail,
  subject: 'Hi',
  htmlContent: '<p>Hi</p>',
  textContent: 'Hi',
};

const letterVersion = {
  channel: MailChannel.letter,
  subject: 'Ihre Rechnung',
  htmlContent: '<p>Guten Tag</p>',
  letterLayoutId: 'layout-1',
};

describe('MailTemplateService', () => {
  describe('deleteMailTemplate', () => {
    const prismaWithCounts = (counts: {
      subscriptionIntervals: number;
      userFlowMails: number;
      mailLog: number;
      giftCodeOfferPurchaseMails?: number;
      giftCodeOfferRedemptionMails?: number;
      giftCodeOfferOrderMails?: number;
      mailSendJobs?: number;
    }) => ({
      mailTemplate: {
        findUnique: vi.fn(async () => ({ id: 't1', _count: counts })),
        delete: vi.fn(async () => undefined),
      },
    });

    it('refuses when assigned to a subscription flow', async () => {
      const prisma = prismaWithCounts({
        subscriptionIntervals: 1,
        userFlowMails: 0,
        mailLog: 0,
      });
      await expect(
        makeService(prisma).deleteMailTemplate('t1')
      ).rejects.toThrow(BadRequestException);
      expect(prisma.mailTemplate.delete).not.toHaveBeenCalled();
    });

    it('refuses when assigned to a system mail', async () => {
      const prisma = prismaWithCounts({
        subscriptionIntervals: 0,
        userFlowMails: 1,
        mailLog: 0,
      });
      await expect(
        makeService(prisma).deleteMailTemplate('t1')
      ).rejects.toThrow(BadRequestException);
    });

    it('refuses when it has already sent mails', async () => {
      const prisma = prismaWithCounts({
        subscriptionIntervals: 0,
        userFlowMails: 0,
        mailLog: 3,
      });
      await expect(
        makeService(prisma).deleteMailTemplate('t1')
      ).rejects.toThrow(BadRequestException);
    });

    it.each([
      'giftCodeOfferPurchaseMails',
      'giftCodeOfferRedemptionMails',
      'giftCodeOfferOrderMails',
    ])('refuses when a gift code offer sends it (%s)', async relation => {
      const prisma = prismaWithCounts({
        subscriptionIntervals: 0,
        userFlowMails: 0,
        mailLog: 0,
        [relation]: 1,
      });

      await expect(
        makeService(prisma).deleteMailTemplate('t1')
      ).rejects.toThrow('gift code offer');
      expect(prisma.mailTemplate.delete).not.toHaveBeenCalled();
    });

    it('refuses when a manual send used it, before the database would, and says what to do', async () => {
      const prisma = prismaWithCounts({
        subscriptionIntervals: 0,
        userFlowMails: 0,
        mailLog: 0,
        mailSendJobs: 2,
      });

      await expect(
        makeService(prisma).deleteMailTemplate('t1')
      ).rejects.toThrow(
        new BadRequestException(
          'This template was used by 2 manual sends, whose history points to it, so it cannot be deleted. Rename it (for example with "old" in front) or change its description so nobody picks it by mistake.'
        )
      );
      expect(prisma.mailTemplate.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({
          include: {
            _count: {
              select: expect.objectContaining({ mailSendJobs: true }),
            },
          },
        })
      );
      expect(prisma.mailTemplate.delete).not.toHaveBeenCalled();
    });

    it('deletes when unused', async () => {
      const prisma = prismaWithCounts({
        subscriptionIntervals: 0,
        userFlowMails: 0,
        mailLog: 0,
      });
      await makeService(prisma).deleteMailTemplate('t1');
      expect(prisma.mailTemplate.delete).toHaveBeenCalledWith({
        where: { id: 't1' },
      });
    });
  });

  describe('createMailTemplate', () => {
    const setup = (features?: any) => {
      const create = vi.fn(async (args: any) => ({ id: 't1', ...args.data }));
      const service = makeService(
        { mailTemplate: { create } },
        {},
        {},
        features
      );

      return { service, create };
    };

    it('stores the shared fields on the template and the words per channel', async () => {
      const { service, create } = setup();

      await service.createMailTemplate({
        name: 'Rechnung',
        description: 'Jährlich',
        context: MailTemplateContext.invoiceCreation,
        variants: [mailVersion, letterVersion],
      });

      expect(create).toHaveBeenCalledWith({
        data: {
          name: 'Rechnung',
          description: 'Jährlich',
          context: MailTemplateContext.invoiceCreation,
          variants: {
            create: [
              {
                channel: MailChannel.mail,
                subject: 'Hi',
                htmlContent: '<p>Hi</p>',
                textContent: 'Hi',
                sameAsMail: false,
                ownAttachments: false,
                letterLayoutId: null,
                attachments: { create: [] },
              },
              {
                channel: MailChannel.letter,
                subject: 'Ihre Rechnung',
                htmlContent: '<p>Guten Tag</p>',
                textContent: null,
                sameAsMail: false,
                ownAttachments: false,
                letterLayoutId: 'layout-1',
                attachments: { create: [] },
              },
            ],
          },
        },
      });
    });

    describe('a letter that says what the email says', () => {
      const sharedLetter = {
        channel: MailChannel.letter,
        subject: 'ignored',
        htmlContent: '<p>ignored</p>',
        sameAsMail: true,
        letterLayoutId: 'layout-1',
      };

      it('stores no words of its own, only its stationery', async () => {
        const { service, create } = setup();

        await service.createMailTemplate({
          name: 'Rechnung',
          variants: [mailVersion, sharedLetter],
        });

        expect(create.mock.calls[0][0].data.variants.create[1]).toEqual({
          channel: MailChannel.letter,
          subject: '',
          htmlContent: '',
          textContent: null,
          sameAsMail: true,
          ownAttachments: false,
          letterLayoutId: 'layout-1',
          attachments: { create: [] },
        });
      });

      it('needs an email to take the words from', async () => {
        const { service, create } = setup();

        await expect(
          service.createMailTemplate({
            name: 'Brief',
            variants: [sharedLetter],
          })
        ).rejects.toThrow(BadRequestException);
        expect(create).not.toHaveBeenCalled();
      });

      it('is a thing of the letter: the email cannot point at itself', async () => {
        const { service } = setup();

        await expect(
          service.createMailTemplate({
            name: 'Mail',
            variants: [{ ...mailVersion, sameAsMail: true }],
          })
        ).rejects.toThrow(BadRequestException);
      });
    });

    it('accepts a template written as a letter only', async () => {
      const { service, create } = setup();

      await service.createMailTemplate({
        name: 'Begleitbrief',
        context: MailTemplateContext.custom,
        variants: [letterVersion],
      });

      expect(create.mock.calls[0][0].data.variants.create).toHaveLength(1);
    });

    it('refuses a template that says nothing on any channel', async () => {
      const { service, create } = setup();

      await expect(
        service.createMailTemplate({ name: 'Leer', variants: [] })
      ).rejects.toThrow(BadRequestException);
      expect(create).not.toHaveBeenCalled();
    });

    it('refuses two versions for the same channel', async () => {
      const { service } = setup();

      await expect(
        service.createMailTemplate({
          name: 'Doppelt',
          variants: [mailVersion, mailVersion],
        })
      ).rejects.toThrow(BadRequestException);
    });

    it('refuses a letter version while letters are switched off', async () => {
      const { service, create } = setup({
        isEnabled: vi.fn(async () => false),
      });

      await expect(
        service.createMailTemplate({
          name: 'Rechnung',
          variants: [mailVersion, letterVersion],
        })
      ).rejects.toThrow(ForbiddenException);
      expect(create).not.toHaveBeenCalled();
    });

    it.each([MailTemplateContext.account, MailTemplateContext.emailChange])(
      'refuses a letter version for a %s template: a link is no use on paper',
      async context => {
        const { service } = setup();

        await expect(
          service.createMailTemplate({
            name: 'Login',
            context,
            variants: [mailVersion, letterVersion],
          })
        ).rejects.toThrow(BadRequestException);
      }
    );
  });

  describe('updateMailTemplate', () => {
    const setup = (
      existingChannels: MailChannel[] = [MailChannel.mail],
      stored: { context: MailTemplateContext | null } | null = {
        context: MailTemplateContext.invoiceCreation,
      }
    ) => {
      const update = vi.fn(async (args: any) => ({ id: 't1', ...args.data }));
      const findUnique = vi.fn(async () => stored && { id: 't1', ...stored });
      const findMany = vi.fn(async () =>
        existingChannels.map(channel => ({ channel }))
      );
      const service = makeService({
        mailTemplate: { update, findUnique },
        mailTemplateVariant: { findMany },
      });

      return { service, update };
    };

    it('keeps the description and the mail type when they are left out', async () => {
      const { service, update } = setup();

      await service.updateMailTemplate('t1', {
        name: 'Rechnung',
        variants: [mailVersion],
      });

      const { data } = update.mock.calls[0][0];
      expect(data.name).toBe('Rechnung');
      expect(data.description).toBeUndefined();
      expect(data.context).toBeUndefined();
    });

    it('clears the description and the mail type when null is handed in', async () => {
      const { service, update } = setup();

      await service.updateMailTemplate('t1', {
        name: 'Rechnung',
        description: null,
        context: null,
        variants: [],
      });

      expect(update.mock.calls[0][0].data).toMatchObject({
        description: null,
        context: null,
      });
    });

    it('keeps the stationery of a letter handed in without letterLayoutId', async () => {
      const { service, update } = setup([MailChannel.mail, MailChannel.letter]);
      const withoutLayout = omit(['letterLayoutId'], letterVersion);

      await service.updateMailTemplate('t1', {
        name: 'Rechnung',
        variants: [withoutLayout],
      });

      const [upsert] = update.mock.calls[0][0].data.variants.upsert;
      expect(upsert.update.letterLayoutId).toBeUndefined();
      expect(upsert.create.letterLayoutId).toBeNull();
    });

    it('sets the letter on the default stationery when letterLayoutId is null', async () => {
      const { service, update } = setup([MailChannel.mail, MailChannel.letter]);

      await service.updateMailTemplate('t1', {
        name: 'Rechnung',
        variants: [{ ...letterVersion, letterLayoutId: null }],
      });

      const [upsert] = update.mock.calls[0][0].data.variants.upsert;
      expect(upsert.update.letterLayoutId).toBeNull();
    });

    it('judges a letter against the mail type it keeps', async () => {
      const { service, update } = setup([MailChannel.mail], {
        context: MailTemplateContext.account,
      });

      await expect(
        service.updateMailTemplate('t1', {
          name: 'Login',
          variants: [letterVersion],
        })
      ).rejects.toThrow(BadRequestException);
      expect(update).not.toHaveBeenCalled();
    });

    it('refuses a template that does not exist, before writing', async () => {
      const { service, update } = setup([], null);

      await expect(
        service.updateMailTemplate('nope', { name: 'X', variants: [] })
      ).rejects.toThrow(
        new NotFoundException(
          'Mail template <nope> not found. mailTemplates lists the existing ones.'
        )
      );
      expect(update).not.toHaveBeenCalled();
    });

    it('writes the versions it is given and leaves the others alone', async () => {
      const { service, update } = setup([MailChannel.mail, MailChannel.letter]);

      await service.updateMailTemplate('t1', {
        name: 'Rechnung',
        context: MailTemplateContext.invoiceCreation,
        variants: [mailVersion],
      });

      const content = {
        channel: MailChannel.mail,
        subject: 'Hi',
        htmlContent: '<p>Hi</p>',
        textContent: 'Hi',
        sameAsMail: false,
        ownAttachments: false,
        letterLayoutId: null,
      };

      expect(update).toHaveBeenCalledWith({
        where: { id: 't1' },
        data: {
          name: 'Rechnung',
          context: MailTemplateContext.invoiceCreation,
          variants: {
            upsert: [
              {
                where: {
                  templateId_channel: {
                    templateId: 't1',
                    channel: MailChannel.mail,
                  },
                },
                create: { ...content, attachments: { create: [] } },
                // No list handed in: the version keeps its documents.
                update: content,
              },
            ],
          },
        },
      });
    });

    it('lets a letter take the words of an email saved before', async () => {
      const { service, update } = setup([MailChannel.mail]);

      await service.updateMailTemplate('t1', {
        name: 'Rechnung',
        variants: [
          {
            channel: MailChannel.letter,
            subject: '',
            htmlContent: '',
            sameAsMail: true,
          },
        ],
      });

      expect(
        update.mock.calls[0][0].data.variants.upsert[0].create.sameAsMail
      ).toBe(true);
    });

    it('saves the shared fields alone when no version is handed in', async () => {
      const { service, update } = setup();

      await service.updateMailTemplate('t1', { name: 'Neu', variants: [] });

      expect(update.mock.calls[0][0].data.variants).toEqual({ upsert: [] });
    });

    it('refuses to turn a template with a letter version into a login mail', async () => {
      const { service, update } = setup([MailChannel.mail, MailChannel.letter]);

      await expect(
        service.updateMailTemplate('t1', {
          name: 'Login',
          context: MailTemplateContext.account,
          variants: [mailVersion],
        })
      ).rejects.toThrow(BadRequestException);
      expect(update).not.toHaveBeenCalled();
    });
  });

  describe('deleteMailTemplateVariant', () => {
    const setup = ({
      channels = [MailChannel.mail, MailChannel.letter],
      subscriptionIntervals = 0,
      userFlowMails = 0,
      letterIntervals = 0,
      letterSameAsMail = false,
    }: {
      letterSameAsMail?: boolean;
      channels?: MailChannel[];
      subscriptionIntervals?: number;
      userFlowMails?: number;
      letterIntervals?: number;
    } = {}) => {
      const remove = vi.fn(async () => undefined);
      const service = makeService({
        mailTemplate: {
          findUnique: vi.fn(async () => ({
            id: 't1',
            variants: channels.map(channel => ({
              channel,
              sameAsMail: channel === MailChannel.letter && letterSameAsMail,
            })),
            _count: { subscriptionIntervals, userFlowMails },
          })),
        },
        subscriptionInterval: { count: vi.fn(async () => letterIntervals) },
        mailTemplateVariant: { delete: remove },
      });

      return { service, remove };
    };

    it('removes a version nothing depends on', async () => {
      const { service, remove } = setup();

      await service.deleteMailTemplateVariant('t1', MailChannel.letter);

      expect(remove).toHaveBeenCalledWith({
        where: {
          templateId_channel: { templateId: 't1', channel: MailChannel.letter },
        },
      });
    });

    it('keeps the email while the letter takes its words from it', async () => {
      const { service, remove } = setup({ letterSameAsMail: true });

      await expect(
        service.deleteMailTemplateVariant('t1', MailChannel.mail)
      ).rejects.toThrow(BadRequestException);
      expect(remove).not.toHaveBeenCalled();
    });

    it('keeps the last version: a template has to say something', async () => {
      const { service, remove } = setup({ channels: [MailChannel.mail] });

      await expect(
        service.deleteMailTemplateVariant('t1', MailChannel.mail)
      ).rejects.toThrow(BadRequestException);
      expect(remove).not.toHaveBeenCalled();
    });

    it('refuses a version the template does not have', async () => {
      const { service } = setup({ channels: [MailChannel.mail] });

      await expect(
        service.deleteMailTemplateVariant('t1', MailChannel.letter)
      ).rejects.toThrow(BadRequestException);
    });

    it('keeps the email while a subscription flow sends the template', async () => {
      const { service, remove } = setup({ subscriptionIntervals: 1 });

      await expect(
        service.deleteMailTemplateVariant('t1', MailChannel.mail)
      ).rejects.toThrow(/subscription flow/);
      expect(remove).not.toHaveBeenCalled();
    });

    it('keeps the email while a system mail sends the template', async () => {
      const { service } = setup({ userFlowMails: 1 });

      await expect(
        service.deleteMailTemplateVariant('t1', MailChannel.mail)
      ).rejects.toThrow(/system mail/);
    });

    it('keeps the letter while an event is switched to letters with it', async () => {
      const { service, remove } = setup({
        subscriptionIntervals: 2,
        letterIntervals: 1,
      });

      await expect(
        service.deleteMailTemplateVariant('t1', MailChannel.letter)
      ).rejects.toThrow(/letter/);
      expect(remove).not.toHaveBeenCalled();
    });

    it('removes the letter of a template flows only mail', async () => {
      const { service, remove } = setup({ subscriptionIntervals: 2 });

      await service.deleteMailTemplateVariant('t1', MailChannel.letter);

      expect(remove).toHaveBeenCalled();
    });
  });

  describe('importFromProvider', () => {
    const makeImportService = (
      remoteTemplates: any[],
      existing: { id: string } | null = null
    ) => {
      const create = vi.fn(async (args: any) => args);
      const upsert = vi.fn(async (args: any) => args);
      const service = makeService(
        {
          mailTemplate: { findUnique: vi.fn(async () => existing), create },
          mailTemplateVariant: { upsert },
        },
        {
          mailProvider: { listTemplates: vi.fn(async () => remoteTemplates) },
        }
      );

      return { service, create, upsert };
    };

    it('creates a local template with an email version for every unknown remote one', async () => {
      const { service, create, upsert } = makeImportService([
        {
          externalId: 'welcome',
          name: 'Welcome',
          html: '<p>a</p>',
          subject: 'A',
        },
        {
          externalId: 'renewal',
          name: 'Renewal',
          html: '<p>b</p>',
          subject: 'B',
        },
      ]);

      await expect(service.importFromProvider()).resolves.toBe(2);
      expect(create).toHaveBeenCalledTimes(2);
      expect(create).toHaveBeenCalledWith({
        data: {
          name: 'Welcome',
          externalMailTemplateId: 'welcome',
          variants: {
            create: {
              channel: MailChannel.mail,
              htmlContent: '<p>a</p>',
              subject: 'A',
            },
          },
        },
      });
      expect(upsert).not.toHaveBeenCalled();
    });

    it('overwrites the email version of a template imported before, and nothing else', async () => {
      const { service, create, upsert } = makeImportService(
        [
          {
            externalId: 'welcome',
            name: 'Welcome',
            html: '<p>a</p>',
            subject: 'A',
          },
        ],
        { id: 't1' }
      );

      await expect(service.importFromProvider()).resolves.toBe(1);
      expect(create).not.toHaveBeenCalled();
      expect(upsert).toHaveBeenCalledWith({
        where: {
          templateId_channel: { templateId: 't1', channel: MailChannel.mail },
        },
        create: {
          templateId: 't1',
          channel: MailChannel.mail,
          htmlContent: '<p>a</p>',
          subject: 'A',
        },
        update: { htmlContent: '<p>a</p>', subject: 'A' },
      });
    });

    it('converts mandrill merge tags in html and subject', async () => {
      const { service, create } = makeImportService([
        {
          externalId: 'welcome',
          name: 'Welcome',
          html: '<p>Hi *|USER_FIRSTNAME|*</p>',
          subject: 'Hello *|USER_NAME|*',
        },
      ]);

      await service.importFromProvider();

      expect(create.mock.calls[0][0].data.variants.create).toMatchObject({
        htmlContent: '<p>Hi {{USER_FIRSTNAME}}</p>',
        subject: 'Hello {{USER_NAME}}',
      });
    });

    it('keeps the local subject when the provider has none', async () => {
      const { service, upsert } = makeImportService(
        [{ externalId: 'plain', name: 'Plain', html: '<p>a</p>' }],
        { id: 't1' }
      );

      await service.importFromProvider();

      expect(upsert.mock.calls[0][0].update).toEqual({
        htmlContent: '<p>a</p>',
      });
      expect(upsert.mock.calls[0][0].create.subject).toBe('');
    });

    it('imports nothing for a provider without a remote template store', async () => {
      const { service, create, upsert } = makeImportService([]);

      await expect(service.importFromProvider()).resolves.toBe(0);
      expect(create).not.toHaveBeenCalled();
      expect(upsert).not.toHaveBeenCalled();
    });

    it('surfaces a provider failure instead of reporting zero imports', async () => {
      const service = makeService(
        {},
        {
          mailProvider: {
            listTemplates: vi.fn(async () => {
              throw new Error('Invalid API key');
            }),
          },
        }
      );

      await expect(service.importFromProvider()).rejects.toThrow(
        'Invalid API key'
      );
    });
  });

  describe('preview (sample data, no subscription)', () => {
    it('renders subject and html with sample subscription data', async () => {
      const service = makeService({});
      const result = await service.preview({
        contextId: 'renewal',
        subscriptionId: null,
        subject:
          'Hi {{user_firstName}} — {{optional_subscription_memberPlan_name}}',
        html: '<p>{{optional_subscription_monthlyAmount_display}}</p>',
        text: null,
      });

      expect(result.subject).toBe('Hi Jane — Jahres-Abo');
      expect(result.html).toContain('CHF 10.00');
      expect(result.attachments).toEqual([]);
    });

    it('attaches the documents chosen on the draft, filled in with the same data', async () => {
      const render = vi.fn(async () => [
        {
          filename: 'Vertrag.pdf',
          contentType: 'application/pdf',
          content: Buffer.from('pdf'),
        },
      ]);
      const service = makeService({}, {}, {}, undefined, { render });

      const result = await service.preview({
        contextId: 'renewal',
        subscriptionId: null,
        subject: 'Hi',
        html: '<p>Hi</p>',
        attachmentIds: ['contract'],
      });

      expect(render).toHaveBeenCalledWith(
        ['contract'],
        expect.objectContaining({
          user: expect.objectContaining({ firstName: 'Jane' }),
        })
      );
      expect(result.attachments).toEqual([
        { filename: 'Vertrag.pdf', pdf: Buffer.from('pdf').toString('base64') },
      ]);
    });
  });

  describe('the login token', () => {
    const user = {
      id: 'reader-1',
      firstName: 'Max',
      name: 'Muster',
      address: {
        streetAddress: 'Bahnhofstrasse',
        streetAddressNumber: '1',
        zipCode: '3000',
        city: 'Bern',
        country: 'CH',
      },
    };
    const prisma = {
      subscription: { findUnique: vi.fn(async () => ({ id: 's1', user })) },
      invoice: { findFirst: vi.fn(async () => null) },
    };
    const html = '<a href="https://example.com/login?jwt={{jwt}}">Login</a>';
    const sampleLink = `<a href="https://example.com/login?jwt=${SAMPLE_JWT}">Login</a>`;

    describe.each([
      ['sample data', null],
      ['a chosen subscription', 's1'],
    ])('with %s', (_, subscriptionId) => {
      it('is a sample in the mail preview and its attachments', async () => {
        const jwtGenerator = vi.fn(async () => 'real-token');
        const render = vi.fn(async () => []);

        const result = await makeService(
          prisma,
          { jwtGenerator },
          {},
          undefined,
          { render }
        ).preview({
          contextId: 'subscription',
          subscriptionId,
          subject: '{{jwt}}',
          html,
          text: '{{jwt}}',
          attachmentIds: ['contract'],
        });

        expect(result.subject).toBe(SAMPLE_JWT);
        expect(result.html).toBe(sampleLink);
        expect(result.text).toBe(SAMPLE_JWT);
        expect(render).toHaveBeenCalledWith(
          ['contract'],
          expect.objectContaining({ jwt: SAMPLE_JWT })
        );
        expect(jwtGenerator).not.toHaveBeenCalled();
      });

      it('is a sample in the letter preview', async () => {
        const jwtGenerator = vi.fn(async () => 'real-token');
        const renderLetter = vi.fn(async () => Buffer.from('%PDF-1.4'));

        await makeService(
          prisma,
          { jwtGenerator },
          { renderLetter, resolveLayout: vi.fn(async () => null) }
        ).previewLetter({ contextId: 'subscription', subscriptionId, html });

        expect(renderLetter).toHaveBeenCalledWith(
          expect.objectContaining({
            data: expect.objectContaining({ jwt: SAMPLE_JWT }),
          })
        );
        expect(jwtGenerator).not.toHaveBeenCalled();
      });

      it('is the editor’s own in the test mail', async () => {
        const jwtGenerator = vi.fn(async (id: string) => `jwt-for-${id}`);
        const sendComposedContent = vi.fn(async () => undefined);

        await makeService(prisma, {
          jwtGenerator,
          sendComposedContent,
        }).sendTest({
          contextId: 'subscription',
          subscriptionId,
          currentUserId: 'editor-1',
          recipient: 'editor@example.com',
          subject: 'Hi',
          html,
        });

        expect(sendComposedContent).toHaveBeenCalledWith(
          expect.objectContaining({
            data: expect.objectContaining({ jwt: 'jwt-for-editor-1' }),
          })
        );
        expect(jwtGenerator).toHaveBeenCalledTimes(1);
      });
    });
  });

  describe('attachments', () => {
    const mail = {
      channel: MailChannel.mail,
      subject: 'Ihr Vertrag',
      htmlContent: '<p>Hallo</p>',
    };
    const letter = {
      channel: MailChannel.letter,
      subject: 'Ihr Vertrag',
      htmlContent: '<p>Guten Tag</p>',
    };
    const sharedLetter = { ...letter, sameAsMail: true };

    const template = (...variants: Record<string, unknown>[]) => ({
      name: 'Vertrag',
      variants: variants as any,
    });
    const withDocuments = (...attachmentIds: string[]) =>
      template({ ...mail, attachmentIds });

    const created = (call: { mock: { calls: any[][] } }) =>
      call.mock.calls[0][0].data.variants.create;
    const upserted = (call: { mock: { calls: any[][] } }) =>
      call.mock.calls[0][0].data.variants.upsert;

    const file = (
      id: string,
      title: string,
      mimeType: string,
      fileSize = 20_000
    ) => ({ id, title, mimeType, fileSize });
    const docx = (id: string, title: string, fileSize?: number) =>
      file(id, title, DOCX_MIME_TYPE, fileSize);

    const documents = [
      docx('contract', 'Vertrag'),
      docx('terms', 'AGB'),
      file('slip', 'Einzahlungsschein', PDF_MIME_TYPE),
      file('photo', 'Foto', 'image/png'),
      ...Array.from({ length: MAX_TEMPLATE_ATTACHMENTS + 1 }, (_, index) =>
        docx(`d${index}`, `Dokument ${index}`)
      ),
      docx('big', 'Katalog', MAX_ATTACHMENT_BYTES / 2 + 1),
      file('bigger', 'Preisliste', PDF_MIME_TYPE, MAX_ATTACHMENT_BYTES / 2 + 1),
    ];

    const prismaMock = ({
      systemMail = null as string | null,
      channel = MailChannel.mail as MailChannel,
      stored = [] as string[],
    } = {}) => ({
      mailTemplate: {
        create: vi.fn(async () => ({ id: 't1' })),
        update: vi.fn(async () => ({ id: 't1' })),
        findUnique: vi.fn(async () => ({ id: 't1', context: null })),
      },
      mailTemplateVariant: {
        findMany: vi.fn(async () => [
          {
            channel,
            attachments: stored.map(documentId => ({ documentId })),
          },
        ]),
      },
      document: {
        findMany: vi.fn(async ({ where }: any) =>
          documents.filter(({ id }) => where.id.in.includes(id))
        ),
      },
      userFlowMail: {
        findFirst: vi.fn(async () =>
          systemMail ? { event: systemMail } : null
        ),
      },
    });

    const renderer = ({ available = true, converts = true } = {}) => ({
      isAvailable: vi.fn(async () => available),
      canConvert: vi.fn(async () => available && converts),
    });

    it('stores the documents with the version they were chosen for, in the order given', async () => {
      const prisma = prismaMock();

      await makeService(prisma).createMailTemplate(
        template(
          { ...mail, attachmentIds: ['terms', 'contract'] },
          { ...letter, attachmentIds: ['slip'] }
        )
      );

      const [storedMail, storedLetter] = created(prisma.mailTemplate.create);

      expect(storedMail.attachments).toEqual({
        create: [
          { documentId: 'terms', position: 0 },
          { documentId: 'contract', position: 1 },
        ],
      });
      expect(storedLetter.attachments).toEqual({
        create: [{ documentId: 'slip', position: 0 }],
      });
    });

    it('creates a template without attachments as before', async () => {
      const prisma = prismaMock();

      await makeService(prisma).createMailTemplate(template(mail));

      expect(created(prisma.mailTemplate.create)[0].attachments).toEqual({
        create: [],
      });
      expect(prisma.document.findMany).not.toHaveBeenCalled();
    });

    it('replaces the documents of a version it updates', async () => {
      const prisma = prismaMock();

      await makeService(prisma).updateMailTemplate(
        't1',
        withDocuments('contract')
      );

      expect(
        upserted(prisma.mailTemplate.update)[0].update.attachments
      ).toEqual({
        deleteMany: {},
        create: [{ documentId: 'contract', position: 0 }],
      });
    });

    it("leaves the other version's documents alone", async () => {
      const prisma = prismaMock();

      await makeService(prisma).updateMailTemplate(
        't1',
        template({ ...mail, attachmentIds: ['contract'] }, letter)
      );

      expect(upserted(prisma.mailTemplate.update)[1].update).not.toHaveProperty(
        'attachments'
      );
    });

    it('removes every document for an empty list', async () => {
      // Also once attachments are gone, and on a system mail.
      const prisma = prismaMock({ systemMail: 'LOGIN_LINK' });

      await makeService(
        prisma,
        {},
        {},
        undefined,
        renderer({ available: false })
      ).updateMailTemplate('t1', withDocuments());

      expect(
        upserted(prisma.mailTemplate.update)[0].update.attachments
      ).toEqual({ deleteMany: {}, create: [] });
    });

    it('keeps the documents of a version updated without a list', async () => {
      const prisma = prismaMock();

      await makeService(prisma).updateMailTemplate('t1', template(mail));

      expect(upserted(prisma.mailTemplate.update)[0].update).not.toHaveProperty(
        'attachments'
      );
    });

    describe('a letter that says what the email says', () => {
      it('keeps no documents of its own: it prints what the email attaches', async () => {
        const prisma = prismaMock();

        await makeService(prisma).updateMailTemplate(
          't1',
          template(
            { ...mail, attachmentIds: ['contract'] },
            // A list left over from when it had its own is not held on to,
            // and nothing in it is checked.
            { ...sharedLetter, attachmentIds: ['gone'] }
          )
        );

        const stored = upserted(prisma.mailTemplate.update)[1].update;

        expect(stored.ownAttachments).toBe(false);
        expect(stored.attachments).toEqual({ deleteMany: {}, create: [] });
      });

      it('keeps its own pages once it is given its own', async () => {
        const prisma = prismaMock();

        await makeService(prisma).updateMailTemplate(
          't1',
          template(
            { ...mail, attachmentIds: ['contract'] },
            { ...sharedLetter, ownAttachments: true, attachmentIds: ['slip'] }
          )
        );

        const stored = upserted(prisma.mailTemplate.update)[1].update;

        expect(stored.ownAttachments).toBe(true);
        expect(stored.attachments).toEqual({
          deleteMany: {},
          create: [{ documentId: 'slip', position: 0 }],
        });
      });

      it('may print none of its own while the email still attaches', async () => {
        const prisma = prismaMock();

        await makeService(prisma).updateMailTemplate(
          't1',
          template(
            { ...mail, attachmentIds: ['contract'] },
            { ...sharedLetter, ownAttachments: true, attachmentIds: [] }
          )
        );

        const stored = upserted(prisma.mailTemplate.update)[1].update;

        expect(stored.ownAttachments).toBe(true);
        expect(stored.attachments).toEqual({ deleteMany: {}, create: [] });
      });
    });

    it('has that choice only for such a letter', async () => {
      const prisma = prismaMock();

      await makeService(prisma).createMailTemplate(
        template(
          { ...mail, ownAttachments: true },
          { ...letter, ownAttachments: true }
        )
      );

      expect(
        created(prisma.mailTemplate.create).map(
          (version: any) => version.ownAttachments
        )
      ).toEqual([false, false]);
    });

    // Attachments ship dark with the letters.
    it('refuses attachments while the medium has them switched off', async () => {
      const prisma = prismaMock();

      await expect(
        makeService(
          prisma,
          {},
          {},
          undefined,
          renderer({ available: false })
        ).createMailTemplate(withDocuments('slip'))
      ).rejects.toThrow(ForbiddenException);
      expect(prisma.mailTemplate.create).not.toHaveBeenCalled();
    });

    // Only a renderer that converts Word documents (Gotenberg) can fill one
    // in; saving it elsewhere would fail every send of the version.
    it('refuses a Word document where none can be converted, naming it', async () => {
      const prisma = prismaMock();

      await expect(
        makeService(
          prisma,
          {},
          {},
          undefined,
          renderer({ converts: false })
        ).createMailTemplate(withDocuments('slip', 'contract'))
      ).rejects.toThrow(/"Vertrag" is a Word document/);
      expect(prisma.mailTemplate.create).not.toHaveBeenCalled();
    });

    it('takes a pdf where no Word document can be converted', async () => {
      const prisma = prismaMock();

      await makeService(
        prisma,
        {},
        {},
        undefined,
        renderer({ converts: false })
      ).createMailTemplate(withDocuments('slip'));

      expect(created(prisma.mailTemplate.create)[0].attachments).toEqual({
        create: [{ documentId: 'slip', position: 0 }],
      });
    });

    // A login link would otherwise wait for a document conversion.
    it('refuses attachments on the email of a template sent as a system mail', async () => {
      const prisma = prismaMock({ systemMail: 'LOGIN_LINK' });

      await expect(
        makeService(prisma).updateMailTemplate('t1', withDocuments('contract'))
      ).rejects.toThrow(/system mail LOGIN_LINK/);
      expect(prisma.userFlowMail.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({ where: { mailTemplateId: 't1' } })
      );
      expect(prisma.mailTemplate.update).not.toHaveBeenCalled();
    });

    it(`refuses more than ${MAX_TEMPLATE_ATTACHMENTS} documents on a version`, async () => {
      const prisma = prismaMock();

      await expect(
        makeService(prisma).createMailTemplate(
          withDocuments(
            ...Array.from(
              { length: MAX_TEMPLATE_ATTACHMENTS + 1 },
              (_, index) => `d${index}`
            )
          )
        )
      ).rejects.toThrow(BadRequestException);
      expect(prisma.mailTemplate.create).not.toHaveBeenCalled();
    });

    describe('a version that already carries too many documents', () => {
      const ids = Array.from(
        { length: MAX_TEMPLATE_ATTACHMENTS + 1 },
        (_, index) => `d${index}`
      );

      it('can still be saved, in another order too', async () => {
        const prisma = prismaMock({ stored: ids });

        await makeService(prisma).updateMailTemplate(
          't1',
          withDocuments(...[...ids].reverse())
        );

        expect(prisma.mailTemplate.update).toHaveBeenCalled();
      });

      it('is still refused when they are too large for any send', async () => {
        const prisma = prismaMock({ stored: ['big', 'bigger'] });

        await expect(
          makeService(prisma).updateMailTemplate(
            't1',
            withDocuments('big', 'bigger')
          )
        ).rejects.toThrow(/too large/);
        expect(prisma.mailTemplate.update).not.toHaveBeenCalled();
      });

      it('takes no further document', async () => {
        const prisma = prismaMock({ stored: ids });

        await expect(
          makeService(prisma).updateMailTemplate(
            't1',
            withDocuments(...ids.slice(1), 'slip')
          )
        ).rejects.toThrow(/at most/);
        expect(prisma.mailTemplate.update).not.toHaveBeenCalled();
      });

      it('does not lift the limit for the other version', async () => {
        const prisma = prismaMock({ channel: MailChannel.letter, stored: ids });

        await expect(
          makeService(prisma).updateMailTemplate('t1', withDocuments(...ids))
        ).rejects.toThrow(/at most/);
        expect(prisma.mailTemplate.update).not.toHaveBeenCalled();
      });
    });

    it('counts the documents of each version on their own', async () => {
      const prisma = prismaMock();
      const some = (from: number) =>
        Array.from({ length: 3 }, (_, index) => `d${from + index}`);

      await makeService(prisma).createMailTemplate(
        template(
          { ...mail, attachmentIds: some(0) },
          { ...letter, attachmentIds: some(3) }
        )
      );

      expect(prisma.mailTemplate.create).toHaveBeenCalled();
    });

    it('refuses documents too large together for a mail to carry', async () => {
      const prisma = prismaMock();

      await expect(
        makeService(prisma).createMailTemplate(withDocuments('big', 'bigger'))
      ).rejects.toThrow(/too large/);
      expect(prisma.mailTemplate.create).not.toHaveBeenCalled();
    });

    it('refuses a document that is neither a Word document nor a pdf', async () => {
      const prisma = prismaMock();

      await expect(
        makeService(prisma).createMailTemplate(withDocuments('photo'))
      ).rejects.toThrow(
        /"Foto" is neither a Word document \(.docx\) nor a pdf/
      );
      expect(prisma.mailTemplate.create).not.toHaveBeenCalled();
    });

    it('refuses a document that does not exist', async () => {
      const prisma = prismaMock();

      await expect(
        makeService(prisma).updateMailTemplate('t1', withDocuments('gone'))
      ).rejects.toThrow(BadRequestException);
      expect(prisma.mailTemplate.update).not.toHaveBeenCalled();
    });

    it('refuses the same document twice', async () => {
      const prisma = prismaMock();

      await expect(
        makeService(prisma).createMailTemplate(
          withDocuments('contract', 'contract')
        )
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('the personal login code in a preview and a test mail', () => {
    const tenantSample = {
      purlCode: 'ABCDE-FGHJK',
      purlQr: '<svg/>',
    };
    const draft = {
      contextId: 'renewal' as const,
      subject: '{{purlCode}}',
      html: '<a href="https://zwoelf.example/code/{{purlCode}}">Login</a>{{purlQr}}',
      text: null,
    };
    const prismaWithSubscription = () => ({
      subscription: {
        findUnique: vi.fn(async () => ({
          id: 's1',
          user: { id: 'u1', firstName: 'Max' },
          memberPlan: { name: 'Monats-Abo' },
        })),
      },
      invoice: { findFirst: vi.fn(async () => null) },
    });
    const mailContext = () => ({
      samplePurlData: vi.fn(async () => tenantSample),
      jwtGenerator: vi.fn(async () => 'jwt'),
      sendComposedContent: vi.fn(async () => undefined),
    });

    it.each([
      ['sample data', null, {}],
      ['a chosen subscription', 's1', prismaWithSubscription()],
    ])(
      "is the login code provider's sample with %s",
      async (_label, subscriptionId, prisma) => {
        const result = await makeService(prisma, mailContext()).preview({
          ...draft,
          subscriptionId,
        });

        expect(result.subject).toBe('ABCDE-FGHJK');
        expect(result.html).toBe(
          '<a href="https://zwoelf.example/code/ABCDE-FGHJK">Login</a><svg/>'
        );
      }
    );

    it('is that sample in a test mail too', async () => {
      const context = mailContext();

      await makeService({}, context).sendTest({
        ...draft,
        subscriptionId: null,
        currentUserId: 'editor-1',
        recipient: 'editor@example.com',
      });

      expect(context.sendComposedContent).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining(tenantSample),
        })
      );
    });
  });

  describe('preview of gift code mails (sample data)', () => {
    it('renders the code, the offer and the paid invoice for a purchase', async () => {
      const result = await makeService({}).preview({
        contextId: 'giftCodePurchase',
        subscriptionId: null,
        subject: 'Your gift {{optional_giftCode_offer_name}}',
        html: '<p>{{optional_giftCode_code}} for {{optional_giftCode_recipientName}}, {{optional_giftCode_memberPlan_name}}, valid until {{optional_giftCode_expiresAt_date}}, paid {{optional_invoice_total_display}}</p>',
        text: null,
      });

      expect(result.subject).toBe('Your gift Jahres-Abo verschenken');
      expect(result.html).toBe(
        '<p>ABCD-EFGH-JKMN for Max Muster, Jahres-Abo, valid until 12.01.2027, paid CHF 120.00</p>'
      );
    });

    it('renders the code and the subscription it paid for a redemption', async () => {
      const result = await makeService({}).preview({
        contextId: 'giftCodeRedemption',
        subscriptionId: null,
        subject: 'Redeemed {{optional_giftCode_code}}',
        html: '<p>{{optional_giftCode_redeemedAt_date}}: {{optional_subscription_memberPlan_name}} until {{optional_subscription_paidUntil_date}}</p>',
        text: null,
      });

      expect(result.subject).toBe('Redeemed ABCD-EFGH-JKMN');
      expect(result.html).toBe(
        '<p>01.02.2026: Jahres-Abo until 31.12.2026</p>'
      );
    });

    // There is no gift code to choose in the editor, so a sample one stands in
    // next to the real subscription.
    it('shows a sample code next to a chosen subscription', async () => {
      const prisma = {
        subscription: {
          findUnique: vi.fn(async () => ({
            id: 's1',
            user: { id: 'u1', firstName: 'Max' },
            memberPlan: { name: 'Monats-Abo' },
          })),
        },
        invoice: { findFirst: vi.fn(async () => null) },
      };

      const result = await makeService(prisma).preview({
        contextId: 'giftCodeRedemption',
        subscriptionId: 's1',
        subject: '{{optional_giftCode_code}}',
        html: '<p>{{user_firstName}}: {{optional_subscription_memberPlan_name}}</p>',
        text: null,
      });

      expect(result.subject).toBe('ABCD-EFGH-JKMN');
      expect(result.html).toBe('<p>Max: Monats-Abo</p>');
    });
  });

  describe('isLetterChannelAvailable', () => {
    it.each([true, false])(
      'reports whether letters are configured (%s)',
      async configured => {
        const service = makeService(
          {},
          {},
          { isConfigured: async () => configured }
        );

        expect(await service.isLetterChannelAvailable()).toBe(configured);
      }
    );
  });

  describe('previewLetter', () => {
    const renderLetter = () =>
      vi.fn(async () => Buffer.from('%PDF-1.4 letter'));
    const resolveLayout = vi.fn(async () => null);

    it('prints the attachments chosen on the draft', async () => {
      const render = renderLetter();
      const service = makeService(
        {},
        {},
        { renderLetter: render, resolveLayout }
      );

      await service.previewLetter({
        contextId: 'renewal',
        subscriptionId: null,
        html: '<p>Hallo</p>',
        attachmentIds: ['contract'],
      });

      expect(render).toHaveBeenCalledWith(
        expect.objectContaining({
          template: expect.objectContaining({ attachmentIds: ['contract'] }),
        })
      );
    });

    it('renders the draft with sample data and a sample address', async () => {
      const render = renderLetter();
      const service = makeService(
        {},
        {},
        { renderLetter: render, resolveLayout }
      );

      const result = await service.previewLetter({
        contextId: 'renewal',
        subscriptionId: null,
        html: '<p>{{optional_subscription_memberPlan_name}}</p>',
      });

      expect(Buffer.from(result.pdf, 'base64').toString()).toBe(
        '%PDF-1.4 letter'
      );
      expect(render).toHaveBeenCalledWith(
        expect.objectContaining({
          template: {
            htmlContent: '<p>{{optional_subscription_memberPlan_name}}</p>',
          },
          addressPosition: 'left',
          data: expect.objectContaining({
            user: expect.objectContaining({ firstName: 'Jane' }),
            optional: expect.objectContaining({
              subscription: expect.objectContaining({ id: expect.any(String) }),
            }),
          }),
          recipient: expect.objectContaining({
            name: 'Jane Doe',
            zip: expect.any(String),
            city: expect.any(String),
            country: 'CH',
          }),
        })
      );
    });

    it("addresses the letter to the chosen subscription's user", async () => {
      const render = renderLetter();
      const user = {
        id: 'u1',
        firstName: 'Max',
        name: 'Muster',
        address: {
          company: null,
          streetAddress: 'Bahnhofstrasse',
          streetAddressNumber: '1',
          streetAddress2: null,
          streetAddress2Number: null,
          zipCode: '3000',
          city: 'Bern',
          country: 'Schweiz',
        },
      };
      const prisma = {
        subscription: {
          findUnique: vi.fn(async () => ({ id: 's1', user })),
        },
        invoice: { findFirst: vi.fn(async () => null) },
      };
      const service = makeService(
        prisma,
        {},
        { renderLetter: render, resolveLayout }
      );

      await service.previewLetter({
        contextId: 'subscription',
        subscriptionId: 's1',
        html: '<p>Hallo</p>',
      });

      expect(prisma.subscription.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({
          include: expect.objectContaining({
            user: { include: { address: true } },
          }),
        })
      );
      expect(render).toHaveBeenCalledWith(
        expect.objectContaining({
          recipient: expect.objectContaining({
            name: 'Max Muster',
            street: 'Bahnhofstrasse',
            city: 'Bern',
            country: 'CH',
          }),
        })
      );
    });

    it('prints the draft on the stationery the editor chose', async () => {
      const render = renderLetter();
      const layout = { headerHtml: '<b>Zwölf</b>' };
      const resolveLayout = vi.fn(async () => layout);
      const service = makeService(
        {},
        {},
        { renderLetter: render, resolveLayout }
      );

      await service.previewLetter({
        contextId: 'renewal',
        subscriptionId: null,
        html: '<p>Hallo</p>',
        letterLayoutId: 'layout-1',
      });

      expect(resolveLayout).toHaveBeenCalledWith('layout-1');
      expect(render).toHaveBeenCalledWith(expect.objectContaining({ layout }));
    });

    it('prints the draft on the default stationery when none is chosen', async () => {
      const render = renderLetter();
      const resolveLayout = vi.fn(async () => null);
      const service = makeService(
        {},
        {},
        { renderLetter: render, resolveLayout }
      );

      await service.previewLetter({
        contextId: 'renewal',
        subscriptionId: null,
        html: '<p>Hallo</p>',
      });

      expect(resolveLayout).toHaveBeenCalledWith(undefined);
      expect(render).toHaveBeenCalledWith(
        expect.objectContaining({ layout: null })
      );
    });

    it('prints the attachments of a gift code mail with a sample code', async () => {
      const render = renderLetter();
      const service = makeService(
        {},
        {},
        { renderLetter: render, resolveLayout }
      );

      await service.previewLetter({
        contextId: 'giftCodePurchase',
        subscriptionId: null,
        html: '<p>{{optional_giftCode_code}}</p>',
        attachmentIds: ['certificate'],
      });

      expect(render).toHaveBeenCalledWith(
        expect.objectContaining({
          template: expect.objectContaining({ attachmentIds: ['certificate'] }),
          data: expect.objectContaining({
            optional: expect.objectContaining({
              giftCode: expect.objectContaining({ code: 'ABCD-EFGH-JKMN' }),
            }),
          }),
        })
      );
    });

    it('refuses a subscription whose user has no usable address', async () => {
      const render = renderLetter();
      const prisma = {
        subscription: {
          findUnique: vi.fn(async () => ({
            id: 's1',
            user: { id: 'u1', email: 'max@example.com', address: null },
          })),
        },
        invoice: { findFirst: vi.fn(async () => null) },
      };
      const service = makeService(
        prisma,
        {},
        { renderLetter: render, resolveLayout }
      );

      await expect(
        service.previewLetter({
          contextId: 'subscription',
          subscriptionId: 's1',
          html: '<p>Hallo</p>',
        })
      ).rejects.toThrow(BadRequestException);
      expect(render).not.toHaveBeenCalled();
    });
  });

  describe('sendTest', () => {
    it('logs the test mail under a uuidv7', async () => {
      const mailContext = {
        jwtGenerator: vi.fn(async () => 'jwt'),
        sendComposedContent: vi.fn(async () => undefined),
      };

      await makeService({}, mailContext).sendTest({
        contextId: 'renewal',
        subscriptionId: null,
        currentUserId: 'u1',
        recipient: 'test@wepublish.ch',
        subject: 'Hi',
        html: '<p>Hi</p>',
      });

      const [{ mailLogID }] = mailContext.sendComposedContent.mock
        .calls[0] as any;
      expect(version(mailLogID)).toBe(7);
    });

    it('attaches the documents chosen on the draft', async () => {
      const mailContext = {
        jwtGenerator: vi.fn(async () => 'jwt'),
        sendComposedContent: vi.fn(async () => undefined),
      };

      await makeService({}, mailContext).sendTest({
        contextId: 'renewal',
        subscriptionId: null,
        currentUserId: 'u1',
        recipient: 'test@wepublish.ch',
        subject: 'Hi',
        html: '<p>Hi</p>',
        attachmentIds: ['contract'],
      });

      expect(mailContext.sendComposedContent).toHaveBeenCalledWith(
        expect.objectContaining({ attachmentIds: ['contract'] })
      );
    });

    // The documents are filled in with the same data as the mail, so a gift
    // code certificate shows the sample code in the test mail.
    it.each([
      ['giftCodePurchase', null],
      ['giftCodeRedemption', expect.any(Date)],
    ] as const)(
      'fills the documents of a %s mail with a sample code',
      async (contextId, redeemedAt) => {
        const mailContext = {
          jwtGenerator: vi.fn(async () => 'jwt'),
          sendComposedContent: vi.fn(async () => undefined),
        };

        await makeService({}, mailContext).sendTest({
          contextId,
          subscriptionId: null,
          currentUserId: 'u1',
          recipient: 'test@wepublish.ch',
          subject: 'Hi',
          html: '<p>Hi</p>',
          attachmentIds: ['certificate'],
        });

        expect(mailContext.sendComposedContent).toHaveBeenCalledWith(
          expect.objectContaining({
            attachmentIds: ['certificate'],
            data: expect.objectContaining({
              optional: expect.objectContaining({
                giftCode: expect.objectContaining({
                  code: 'ABCD-EFGH-JKMN',
                  redeemedAt,
                }),
              }),
            }),
          })
        );
      }
    );
  });

  describe('getPlaceholderKeysByContext (server source of truth)', () => {
    it('derives the resolvable keys (incl. computed) per context', () => {
      const groups = makeService({}).getPlaceholderKeysByContext();
      const renewal = groups.find(g => g.contextId === 'renewal');
      const keys = renewal!.keys.map(k => k.key);

      // raw, relational, computed and date-format keys all present
      expect(keys).toContain('user_email');
      expect(keys).toContain('optional_subscription_memberPlan_name');
      expect(keys).toContain('optional_subscription_monthlyAmount_display');
      expect(keys).toContain('optional_subscription_startsAt_date');
      expect(keys).toContain('optional_invoice_total_display');
    });

    it('lists the gift code keys for the gift code mails', () => {
      const groups = makeService({}).getPlaceholderKeysByContext();
      const keysOf = (contextId: string) =>
        groups.find(g => g.contextId === contextId)?.keys.map(k => k.key) ?? [];

      expect(keysOf('giftCodePurchase')).toEqual(
        expect.arrayContaining([
          'optional_giftCode_code',
          'optional_giftCode_recipientName',
          'optional_giftCode_offer_name',
          'optional_giftCode_memberPlan_name',
          'optional_giftCode_expiresAt_date',
          'optional_invoice_total_display',
        ])
      );
      expect(keysOf('giftCodeRedemption')).toEqual(
        expect.arrayContaining([
          'optional_giftCode_code',
          'optional_giftCode_redeemedAt_date',
          'optional_subscription_memberPlan_name',
          'optional_subscription_paidUntil_date',
          'optional_invoice_total_display',
        ])
      );
      expect(keysOf('renewal')).not.toContain('optional_giftCode_code');
    });
  });
});
