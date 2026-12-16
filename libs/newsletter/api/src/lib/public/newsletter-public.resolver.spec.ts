import { INestApplication } from '@nestjs/common';
import { ApolloDriver, ApolloDriverConfig } from '@nestjs/apollo';
import { GraphQLModule } from '@nestjs/graphql';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { NewsletterSnapshotService } from '../send/newsletter-snapshot.service';
import { NewsletterTokens } from '../tokens/newsletter-token';
import { NEWSLETTER_TOKENS } from '../tokens/newsletter-tokens.provider';
import { NewsletterPublicResolver } from './newsletter-public.resolver';
import { NewsletterUnsubscribeService } from './newsletter-unsubscribe.service';

const CAMPAIGN_ID = '0190f5a2-b3c4-4d5e-8f6a-000000000001';
const tokens = new NewsletterTokens(
  new Map([[1, Buffer.from('k'.repeat(32))]])
);

describe('NewsletterPublicResolver', () => {
  let app: INestApplication;
  const unsubscribe = { info: vi.fn(), unsubscribe: vi.fn() };
  const snapshots = { webVersion: vi.fn() };

  const gql = (query: string, variables: Record<string, unknown>) =>
    request(app.getHttpServer()).post('/').send({ query, variables });

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [
        GraphQLModule.forRoot<ApolloDriverConfig>({
          driver: ApolloDriver,
          autoSchemaFile: true,
          path: '/',
          cache: 'bounded',
        }),
      ],
      providers: [
        NewsletterPublicResolver,
        { provide: NewsletterUnsubscribeService, useValue: unsubscribe },
        { provide: NewsletterSnapshotService, useValue: snapshots },
        { provide: NEWSLETTER_TOKENS, useValue: tokens },
      ],
    }).compile();

    app = module.createNestApplication();
    await app.listen(0, '127.0.0.1');
  });

  afterAll(() => app.close());
  beforeEach(() => vi.clearAllMocks());

  it('names the list of an unsubscribe link', async () => {
    unsubscribe.info.mockResolvedValue({ listName: 'Morgenpost' });

    const res = await gql(
      `query($token: String!) { newsletterUnsubscribeInfo(token: $token) { listName } }`,
      { token: 't' }
    );

    expect(res.body.data.newsletterUnsubscribeInfo).toEqual({
      listName: 'Morgenpost',
    });
    expect(unsubscribe.info).toHaveBeenCalledWith('t');
  });

  it('answers null for a broken unsubscribe link', async () => {
    unsubscribe.info.mockResolvedValue(null);
    unsubscribe.unsubscribe.mockResolvedValue(null);

    const info = await gql(
      `query($token: String!) { newsletterUnsubscribeInfo(token: $token) { listName } }`,
      { token: 't' }
    );
    const done = await gql(
      `mutation($token: String!) { unsubscribeNewsletter(token: $token) { listName } }`,
      { token: 't' }
    );

    expect(info.body.data.newsletterUnsubscribeInfo).toBeNull();
    expect(done.body.data.unsubscribeNewsletter).toBeNull();
  });

  it('unsubscribes through the mutation', async () => {
    unsubscribe.unsubscribe.mockResolvedValue({ listName: 'Morgenpost' });

    const res = await gql(
      `mutation($token: String!) { unsubscribeNewsletter(token: $token) { listName } }`,
      { token: 't' }
    );

    expect(res.body.data.unsubscribeNewsletter).toEqual({
      listName: 'Morgenpost',
    });
    expect(unsubscribe.unsubscribe).toHaveBeenCalledWith('t');
  });

  it('serves the web version of a web token only', async () => {
    snapshots.webVersion.mockResolvedValue('<p>Ausgabe</p>');

    const res = await gql(
      `query($token: String!) { newsletterWebVersion(token: $token) }`,
      { token: tokens.sign({ kind: 'web', id: CAMPAIGN_ID }) }
    );
    const wrongKind = await gql(
      `query($token: String!) { newsletterWebVersion(token: $token) }`,
      { token: tokens.sign({ kind: 'unsubscribe', id: CAMPAIGN_ID }) }
    );

    expect(res.body.data.newsletterWebVersion).toBe('<p>Ausgabe</p>');
    expect(snapshots.webVersion).toHaveBeenCalledTimes(1);
    expect(snapshots.webVersion).toHaveBeenCalledWith(CAMPAIGN_ID);
    expect(wrongKind.body.data.newsletterWebVersion).toBeNull();
  });
});
