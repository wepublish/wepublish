import { ApolloDriverConfig } from '@nestjs/apollo';
import { INestApplication } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { GraphQLModule } from '@nestjs/graphql';
import { NodeAdapter } from '@nestjs/platform-node';
import { Test, TestingModule } from '@nestjs/testing';
import { AuthSession, AuthSessionType } from '@wepublish/authentication/api';
import { OneOfGuard } from '@wepublish/nest-modules';
import {
  CanGetInvoice,
  CanGetInvoices,
  CanGetSubscriptions,
} from '@wepublish/permissions';
import { PermissionsGuard } from '@wepublish/permissions/api';
import { NodeApolloDriver } from '@wepublish/utils/api';
import request from 'supertest';
import { undescribedIn } from '../../testing/undescribed';
import { DashboardInvoiceResolver } from './dashboard-invoice.resolver';
import { DashboardInvoiceService } from './dashboard-invoice.service';

const revenueSummaryQuery = `
  query RevenueSummary($start: DateTime!, $end: DateTime) {
    revenueSummary(start: $start, end: $end) {
      start
      end
      currency
      amount
      invoiceCount
      manuallyPaidAmount
      manuallyPaidCount
      openAmount
      openCount
      byMemberPlan {
        memberPlan
        amount
        invoiceCount
      }
      byMonth {
        month
        amount
        invoiceCount
      }
    }
  }
`;

const summary = {
  start: new Date('2026-11-01T00:00:00.000Z'),
  end: new Date('2026-12-01T00:00:00.000Z'),
  currency: 'CHF',
  amount: 3_000_000_000,
  invoiceCount: 200,
  manuallyPaidAmount: 1450,
  manuallyPaidCount: 1,
  openAmount: 13500,
  openCount: 2,
  byMemberPlan: [
    { memberPlan: 'Yearly', amount: 2_999_995_500, invoiceCount: 199 },
    { memberPlan: null, amount: 4500, invoiceCount: 1 },
  ],
  byMonth: [{ month: '2026-11', amount: 3_000_000_000, invoiceCount: 200 }],
};

const userWith = (...permissionIDs: string[]) =>
  ({
    type: AuthSessionType.User,
    id: 'session-1',
    user: { id: 'user-1' },
    roles: [{ id: 'reader', permissionIDs }],
  }) as unknown as AuthSession;

describe('DashboardInvoiceResolver.revenueSummary', () => {
  let app: INestApplication;
  let session: AuthSession | undefined;
  const revenueSummary = vi.fn();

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
        DashboardInvoiceResolver,
        { provide: DashboardInvoiceService, useValue: { revenueSummary } },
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
    revenueSummary.mockResolvedValue([summary]);
  });

  const ask = (variables: object) =>
    request(app.getHttpServer())
      .post('/')
      .send({ query: revenueSummaryQuery, variables })
      .expect(200);

  test.each([
    ['without a session', undefined],
    [
      'with other permissions',
      userWith(CanGetInvoice.id, CanGetSubscriptions.id),
    ],
  ])('is refused %s', async (_, refusedSession) => {
    session = refusedSession;

    const { body } = await ask({ start: '2026-11-01T00:00:00.000Z' });

    expect(body.data).toBeNull();
    expect(body.errors[0].message).toBe('Forbidden resource');
    expect(revenueSummary).not.toHaveBeenCalled();
  });

  test('answers with the summary of the range, amounts above 32 bits included', async () => {
    session = userWith(CanGetInvoices.id);

    const { body } = await ask({
      start: '2026-11-01T00:00:00.000Z',
      end: '2026-12-01T00:00:00.000Z',
    });

    expect(body.errors).toBeUndefined();
    expect(body.data.revenueSummary).toEqual(
      JSON.parse(JSON.stringify([summary]))
    );
    expect(revenueSummary).toHaveBeenCalledWith(
      new Date('2026-11-01T00:00:00.000Z'),
      new Date('2026-12-01T00:00:00.000Z')
    );
  });

  test('goes up to now by default', async () => {
    session = userWith(CanGetInvoices.id);
    const before = Date.now();

    await ask({ start: '2026-11-01T00:00:00.000Z' });

    const [[, end]] = revenueSummary.mock.calls;
    expect(end.getTime()).toBeGreaterThanOrEqual(before);
    expect(end.getTime()).toBeLessThanOrEqual(Date.now());
  });

  test('describes the query, its arguments and every field', async () => {
    await expect(
      undescribedIn(app, 'revenueSummary', [
        'RevenueSummary',
        'RevenueSummaryMemberPlan',
        'RevenueSummaryMonth',
      ])
    ).resolves.toEqual([]);
  });
});
