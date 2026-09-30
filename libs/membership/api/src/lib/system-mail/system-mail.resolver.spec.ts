import { AuthSessionType } from '@wepublish/authentication/api';
import { BadRequestException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaClient, User, UserEvent, UserFlowMail } from '@prisma/client';
import { SystemMailResolver } from './system-mail.resolver';
import { MailContext } from '@wepublish/mail/api';

const mockTemplate1: UserFlowMail = {
  id: 'c29a088f-40f0-4578-a6c4-810249902495',
  event: UserEvent.ACCOUNT_CREATION,
  mailTemplateId: 'ef054424-8749-408c-bff8-198260ddf9ee',
  createdAt: new Date(),
  modifiedAt: new Date(),
};

const mockTemplate2: UserFlowMail = {
  id: 'e57efaa2-afd4-42b0-81f0-f22278b45f1e',
  event: UserEvent.LOGIN_LINK,
  mailTemplateId: '7df91a48-f12c-477c-be37-25b5490a65d3',
  createdAt: new Date(),
  modifiedAt: new Date(),
};

const prismaServiceMock = {
  userFlowMail: {
    findMany: vi.fn((): UserFlowMail[] => [mockTemplate1, mockTemplate2]),
    findUnique: vi.fn(({ where: { event } }): UserFlowMail =>
      [mockTemplate1, mockTemplate2].find(m => m.event === event)!
    ),
    update: vi.fn((): void => undefined),
  },
  mailTemplateVariant: {
    findUnique: vi.fn(async (): Promise<{ id: string } | null> => ({
      id: 'variant-1',
    })),
  },
  mailTemplateAttachment: {
    // Only what the email carries: a letter's own pages do not hold up a
    // login link.
    count: vi.fn(async ({ where }: any) =>
      (
        where.variant.templateId === 'with-attachments' &&
        where.variant.channel === 'mail'
      ) ?
        2
      : 0
    ),
  },
};

const mailContestMock = {
  getUserTemplateId: vi.fn((): string => 'test-template'),
  sendComposedMail: vi.fn(() => ({ subject: '' })),
  sendMail: vi.fn((): void => undefined),
};

const FAKE_USER: User = {
  id: 'u02rufq3n',
  createdAt: new Date(),
  modifiedAt: new Date(),
  email: 'test@example.com',
  flair: null,
  name: 'Test User',
  active: false,
  roleIDs: [],
  emailVerifiedAt: new Date(),
  firstName: 'aaa',
  password: 'aaa',
  lastLogin: null,
  userImageID: null,
  birthday: new Date(),
  note: null,
  pendingEmail: null,
  pendingEmailAt: null,
  pendingEmailTokenHash: null,
  pendingEmailSessionId: null,
  newsletterConfirmedAt: null,
  totpSecret: null,
  totpEnabled: false,
  totpExempt: false,
  properties: [],
};

describe('SystemMailResolver', () => {
  let resolver: SystemMailResolver;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SystemMailResolver,
        { provide: PrismaClient, useValue: prismaServiceMock },
        { provide: MailContext, useValue: mailContestMock },
      ],
    }).compile();

    resolver = module.get<SystemMailResolver>(SystemMailResolver);
  });

  it('is defined', () => {
    expect(resolver).toBeDefined();
  });

  it('returns all templates for get action', async () => {
    const result = await resolver.systemMails();
    expect(result.length).toEqual(2);
    expect(result[0].event).toEqual(UserEvent.ACCOUNT_CREATION);
    expect(result[1].event).toEqual(UserEvent.LOGIN_LINK);
  });

  it('returns all templates for update action', async () => {
    const result = await resolver.updateSystemMail({
      event: UserEvent.ACCOUNT_CREATION,
      mailTemplateId: '0c517621-4707-49e2-8994-1eeb4cc13b01',
    });

    expect(result.length).toEqual(2);
    expect(result[0].event).toEqual(UserEvent.ACCOUNT_CREATION);
    expect(result[1].event).toEqual(UserEvent.LOGIN_LINK);
  });

  it('refuses a template written as a letter only: a system mail is an email', async () => {
    prismaServiceMock.userFlowMail.update.mockClear();
    prismaServiceMock.mailTemplateVariant.findUnique.mockResolvedValueOnce(
      null
    );

    await expect(
      resolver.updateSystemMail({
        event: UserEvent.ACCOUNT_CREATION,
        mailTemplateId: 'letter-only',
      })
    ).rejects.toThrow(/email version/);
    expect(
      prismaServiceMock.mailTemplateVariant.findUnique
    ).toHaveBeenCalledWith({
      where: {
        templateId_channel: { templateId: 'letter-only', channel: 'mail' },
      },
    });
    expect(prismaServiceMock.userFlowMail.update).not.toHaveBeenCalled();
  });

  // A login link must not wait for a document conversion.
  it('refuses a template that carries attachments', async () => {
    prismaServiceMock.userFlowMail.update.mockClear();

    await expect(
      resolver.updateSystemMail({
        event: UserEvent.LOGIN_LINK,
        mailTemplateId: 'with-attachments',
      })
    ).rejects.toThrow(BadRequestException);
    expect(prismaServiceMock.userFlowMail.update).not.toHaveBeenCalled();
  });

  it('clears a system mail without asking about attachments', async () => {
    prismaServiceMock.mailTemplateAttachment.count.mockClear();

    await resolver.updateSystemMail({
      event: UserEvent.LOGIN_LINK,
      mailTemplateId: undefined,
    } as any);

    expect(
      prismaServiceMock.mailTemplateAttachment.count
    ).not.toHaveBeenCalled();
  });

  it('should test the system mail', async () => {
    const result = await resolver.testSystemMail(
      {
        type: AuthSessionType.User,
        user: FAKE_USER,
      } as any,
      UserEvent.ACCOUNT_CREATION
    );
    expect(result).toBeTruthy();
  });
});
