import { ApolloDriverConfig } from '@nestjs/apollo';
import { INestApplication } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { GraphQLModule } from '@nestjs/graphql';
import { NodeAdapter } from '@nestjs/platform-node';
import { Test, TestingModule } from '@nestjs/testing';
import { AuthSession, AuthSessionType } from '@wepublish/authentication/api';
import { OneOfGuard } from '@wepublish/nest-modules';
import {
  CanGetInvoices,
  CanGetSubscription,
  CanGetSubscriptions,
} from '@wepublish/permissions';
import { PermissionsGuard } from '@wepublish/permissions/api';
import { NodeApolloDriver } from '@wepublish/utils/api';
import request from 'supertest';
import { undescribedIn } from '../../testing/undescribed';
import { DashboardSubscriptionResolver } from './dashboard-subscription.resolver';
import { DashboardSubscriptionService } from './dashboard-subscription.service';

const subscriptionSummaryQuery = `
  query SubscriptionSummary(
    $start: DateTime!
    $end: DateTime
    $memberPlanIds: [String!]
  ) {
    subscriptionSummary(
      start: $start
      end: $end
      memberPlanIds: $memberPlanIds
    ) {
      start
      end
      activeAtStart
      activeAtEnd
      created
      replaced
      renewed
      deactivated
      overdue
      byMemberPlan {
        memberPlanId
        memberPlan
        activeAtEnd
        created
        deactivated
      }
      byMonth {
        month
        activeAtEnd
        created
        replaced
        renewed
        deactivated
      }
      deactivationReasons {
        reason
        count
      }
    }
  }
`;

const summary = {
  start: new Date('2026-11-01T00:00:00.000Z'),
  end: new Date('2026-11-30T23:59:59.999Z'),
  activeAtStart: 100,
  activeAtEnd: 105,
  created: 12,
  replaced: 1,
  renewed: 30,
  deactivated: 5,
  overdue: 3,
  byMemberPlan: [
    {
      memberPlanId: 'plan-a',
      memberPlan: 'Abo A',
      activeAtEnd: 105,
      created: 12,
      deactivated: 5,
    },
  ],
  byMonth: [
    {
      month: '2026-11',
      activeAtEnd: 105,
      created: 12,
      replaced: 1,
      renewed: 30,
      deactivated: 5,
    },
  ],
  deactivationReasons: [{ reason: 'userSelfDeactivated', count: 5 }],
};

const userWith = (...permissionIDs: string[]) =>
  ({
    type: AuthSessionType.User,
    id: 'session-1',
    user: { id: 'user-1' },
    roles: [{ id: 'reader', permissionIDs }],
  }) as unknown as AuthSession;

describe('DashboardSubscriptionResolver.subscriptionSummary', () => {
  let app: INestApplication;
  let session: AuthSession | undefined;
  const subscriptionSummary = vi.fn();

  beforeAll(async () => {
    const module: TestingModule = await Test.createTestingModule({
      imports: [
        GraphQLModule.forRoot<ApolloDriverConfig>({
          driver: NodeApolloDriver,
          autoSchemaFile: true,
          path: '/',
          cache: 'bounded',
          context: ({ req }: { req: { user?: AuthSession } }) => {
            req.user = session;
            return { req };
          },
        }),
      ],
      providers: [
        DashboardSubscriptionResolver,
        {
          provide: DashboardSubscriptionService,
          useValue: { subscriptionSummary },
        },
        { provide: APP_GUARD, useClass: OneOfGuard },
        PermissionsGuard,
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
    subscriptionSummary.mockResolvedValue(summary);
  });

  const ask = (variables: object) =>
    request(app.getHttpServer())
      .post('/')
      .send({ query: subscriptionSummaryQuery, variables })
      .expect(200);

  test.each([
    ['without a session', undefined],
    [
      'with other permissions',
      userWith(CanGetSubscription.id, CanGetInvoices.id),
    ],
  ])('is refused %s', async (_, refusedSession) => {
    session = refusedSession;

    const { body } = await ask({ start: '2026-11-01T00:00:00.000Z' });

    expect(body.data).toBeNull();
    expect(body.errors[0].message).toBe('Forbidden resource');
    expect(subscriptionSummary).not.toHaveBeenCalled();
  });

  test('answers with the summary of the range and the member plans', async () => {
    session = userWith(CanGetSubscriptions.id);

    const { body } = await ask({
      start: '2026-11-01T00:00:00.000Z',
      end: '2026-11-30T00:00:00.000Z',
      memberPlanIds: ['plan-a'],
    });

    expect(body.errors).toBeUndefined();
    expect(body.data.subscriptionSummary).toEqual(
      JSON.parse(JSON.stringify(summary))
    );
    expect(subscriptionSummary).toHaveBeenCalledWith(
      new Date('2026-11-01T00:00:00.000Z'),
      new Date('2026-11-30T00:00:00.000Z'),
      ['plan-a']
    );
  });

  test('goes up to now and covers every member plan by default', async () => {
    session = userWith(CanGetSubscriptions.id);
    const before = Date.now();

    await ask({ start: '2026-11-01T00:00:00.000Z' });

    const [[, end, memberPlanIds]] = subscriptionSummary.mock.calls;
    expect(end.getTime()).toBeGreaterThanOrEqual(before);
    expect(end.getTime()).toBeLessThanOrEqual(Date.now());
    expect(memberPlanIds).toEqual([]);
  });

  test('describes the query, its arguments and every field', async () => {
    await expect(
      undescribedIn(app, 'subscriptionSummary', [
        'SubscriptionSummary',
        'SubscriptionSummaryMemberPlan',
        'SubscriptionSummaryMonth',
        'SubscriptionSummaryDeactivationReason',
      ])
    ).resolves.toEqual([]);
  });
});
