import { INestApplication } from '@nestjs/common';
import { ApolloDriverConfig } from '@nestjs/apollo';
import { APP_GUARD } from '@nestjs/core';
import { GraphQLModule } from '@nestjs/graphql';
import { NodeAdapter } from '@nestjs/platform-node';
import { Test } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import {
  AuthenticatedGuard,
  AuthSession,
  AuthSessionType,
} from '@wepublish/authentication/api';
import { FeaturesService } from '@wepublish/features/api';
import { MailContext } from '@wepublish/mail/api';
import { OneOfGuard } from '@wepublish/nest-modules';
import {
  CanGetMailTemplates,
  CanGetUsers,
  CanSendMailTemplates,
} from '@wepublish/permissions';
import { PermissionsGuard } from '@wepublish/permissions/api';
import { NodeApolloDriver } from '@wepublish/utils/api';
import request from 'supertest';
import { MailTemplateAttachmentDataloader } from './mail-template-attachment.dataloader';
import { MailTemplateMemberPlanDataloader } from './mail-template-member-plan.dataloader';
import {
  MailTemplateLetterDetailDataloader,
  MailTemplateVariantDataloader,
  MailTemplateVariantSummaryDataloader,
} from './mail-template-variant.dataloader';
import { MailTemplatesResolver } from './mail-template.resolver';
import { MailTemplateService } from './mail-template.service';
import { UsedMailTemplateDataloader } from './used-mail-template.dataloader';

const query = `
  query LetterChannelAvailable {
    letterChannelAvailable
  }
`;

const userWith = (...permissionIDs: string[]) =>
  ({
    type: AuthSessionType.User,
    id: 'session-1',
    user: { id: 'user-1' },
    roles: [{ id: 'role-1', permissionIDs }],
  }) as unknown as AuthSession;

const apiKeyWith = (...permissions: string[]): AuthSession => ({
  type: AuthSessionType.ApiToken,
  id: 'api-token-1',
  name: 'Assistant',
  token: 'secret',
  permissions,
  createdBy: { id: 'creator-1', email: 'creator@example.test' },
});

describe('letterChannelAvailable', () => {
  let app: INestApplication;
  let session: AuthSession | undefined;
  const isLetterChannelAvailable = vi.fn(async () => true);
  const isEnabled = vi.fn(async () => true);

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [
        GraphQLModule.forRoot<ApolloDriverConfig>({
          driver: NodeApolloDriver,
          autoSchemaFile: true,
          path: '/',
          context: ({ req }: { req: { user?: AuthSession } }) => {
            req.user = session;
            return { req };
          },
        }),
      ],
      providers: [
        MailTemplatesResolver,
        { provide: PrismaClient, useValue: {} },
        { provide: MailContext, useValue: {} },
        {
          provide: MailTemplateService,
          useValue: { isLetterChannelAvailable },
        },
        { provide: UsedMailTemplateDataloader, useValue: {} },
        { provide: MailTemplateVariantDataloader, useValue: {} },
        { provide: MailTemplateVariantSummaryDataloader, useValue: {} },
        { provide: MailTemplateLetterDetailDataloader, useValue: {} },
        { provide: MailTemplateMemberPlanDataloader, useValue: {} },
        { provide: MailTemplateAttachmentDataloader, useValue: {} },
        { provide: FeaturesService, useValue: { isEnabled } },
        { provide: APP_GUARD, useClass: OneOfGuard },
        PermissionsGuard,
        AuthenticatedGuard,
      ],
    }).compile();

    app = module.createNestApplication(new NodeAdapter());
    await app.listen(0, '127.0.0.1');
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    session = undefined;
  });

  const ask = () => request(app.getHttpServer()).post('/').send({ query });

  it.each([
    ['the template editor', userWith(CanGetMailTemplates.id)],
    ['the send page', userWith(CanSendMailTemplates.id)],
    ['both', userWith(CanGetMailTemplates.id, CanSendMailTemplates.id)],
    ['an api key of the template editor', apiKeyWith(CanGetMailTemplates.id)],
  ])('answers whoever may use %s', async (_who, permitted) => {
    session = permitted;

    await ask()
      .expect(200)
      .expect(({ body }) => {
        expect(body.errors).toBeUndefined();
        expect(body.data.letterChannelAvailable).toBe(true);
      });
    expect(isLetterChannelAvailable).toHaveBeenCalled();
  });

  it.each([
    ['nobody signed in', undefined],
    ['someone with neither permission', userWith(CanGetUsers.id)],
  ])('turns away %s', async (_who, refused) => {
    session = refused;

    await ask()
      .expect(200)
      .expect(({ body }) => {
        expect(body.data).toBeNull();
        expect(body.errors[0].extensions.code).toBe('FORBIDDEN');
      });
    expect(isLetterChannelAvailable).not.toHaveBeenCalled();
  });

  it('stays behind the paper-letters feature', async () => {
    session = userWith(CanGetMailTemplates.id);
    isEnabled.mockResolvedValueOnce(false);

    await ask()
      .expect(200)
      .expect(({ body }) => {
        expect(body.data).toBeNull();
        expect(body.errors[0].message).toContain('paper-letters');
      });
    expect(isLetterChannelAvailable).not.toHaveBeenCalled();
  });
});
