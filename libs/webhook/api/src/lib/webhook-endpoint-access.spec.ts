import { FakeWebhookPrisma } from './testing/fake-webhook-prisma';
import {
  ACCESS_CACHE_MS,
  WebhookEndpointAccess,
} from './webhook-endpoint-access';

const endpoint = {
  id: 'endpoint-1',
  createdById: 'creator' as string | null,
  apiTokenId: null as string | null,
  includePersonalData: false,
};

describe('WebhookEndpointAccess', () => {
  let db: FakeWebhookPrisma;
  let access: WebhookEndpointAccess;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-08T10:00:00Z'));

    db = new FakeWebhookPrisma();
    db.userRole.add({ id: 'admin', permissionIDs: [] });
    db.userRole.add({ id: 'editor', permissionIDs: [] });
    db.userRole.add({ id: 'crm', permissionIDs: ['CAN_GET_USER'] });
    db.userRole.add({
      id: 'integrations',
      permissionIDs: ['CAN_GET_USER', 'CAN_CREATE_API_TOKEN'],
    });
    db.user.add({ id: 'creator', active: true, roleIDs: ['admin'] });
    access = new WebhookEndpointAccess(db.asPrisma());
  });

  afterEach(() => vi.useRealTimers());

  it('allows an endpoint whose creator may read the event', async () => {
    await expect(access.check(endpoint, 'user.created')).resolves.toEqual({
      allowed: true,
    });
  });

  it('allows a creator who holds the read permission through a custom role', async () => {
    db.user.rows[0].roleIDs = ['crm'];

    await expect(access.check(endpoint, 'user.created')).resolves.toEqual({
      allowed: true,
    });
  });

  it.each([
    [
      'was demoted to a role without the read permission',
      { roleIDs: ['editor'] },
    ],
    ['has no role left', { roleIDs: [] }],
    ['was deactivated', { active: false }],
  ])('refuses when the creator %s', async (_, change) => {
    Object.assign(db.user.rows[0], change);

    await expect(access.check(endpoint, 'user.created')).resolves.toEqual({
      allowed: false,
      reason: expect.any(String),
    });
  });

  it('refuses when the creator was deleted', async () => {
    db.user.rows = [];

    await expect(access.check(endpoint, 'user.created')).resolves.toMatchObject(
      {
        allowed: false,
      }
    );
    await expect(
      access.check(
        { ...endpoint, id: 'endpoint-2', createdById: null },
        'user.created'
      )
    ).resolves.toMatchObject({ allowed: false });
  });

  it('refuses an event type that is not in the catalogue', async () => {
    await expect(
      access.check(endpoint, 'user.exploded')
    ).resolves.toMatchObject({
      allowed: false,
    });
  });

  describe('an endpoint registered with an API key', () => {
    const viaKey = { ...endpoint, createdById: null, apiTokenId: 'key-1' };
    const inAYear = new Date('2027-12-08T10:00:00Z');

    beforeEach(() => {
      db.apiToken.add({
        id: 'key-1',
        createdById: 'creator',
        scopes: ['CAN_GET_USER', 'CAN_MANAGE_WEBHOOKS'],
        revokedAt: null,
        expiresAt: inAYear,
      });
    });

    it('is allowed while the key is good and scoped for the event', async () => {
      await expect(access.check(viaKey, 'user.created')).resolves.toEqual({
        allowed: true,
      });
    });

    it.each([
      ['was revoked', { revokedAt: new Date('2026-12-01T00:00:00Z') }],
      ['has expired', { expiresAt: new Date('2026-12-01T00:00:00Z') }],
      ['is not scoped for the event', { scopes: ['CAN_MANAGE_WEBHOOKS'] }],
    ])('is refused when the key %s', async (_, change) => {
      Object.assign(db.apiToken.rows[0], change);

      await expect(access.check(viaKey, 'user.created')).resolves.toMatchObject(
        {
          allowed: false,
        }
      );
    });

    it('is refused when the key was deleted', async () => {
      db.apiToken.rows = [];

      await expect(access.check(viaKey, 'user.created')).resolves.toMatchObject(
        {
          allowed: false,
        }
      );
    });

    // The rule calls made with the key follow: a scope is only worth what
    // its creator still holds.
    it('is refused when the creator lost a permission the key is scoped for', async () => {
      db.user.rows[0].roleIDs = ['editor'];

      await expect(access.check(viaKey, 'user.created')).resolves.toMatchObject(
        {
          allowed: false,
        }
      );
    });

    it('is refused when the creator may no longer create API keys', async () => {
      db.user.rows[0].roleIDs = ['crm'];

      await expect(access.check(viaKey, 'user.created')).resolves.toMatchObject(
        {
          allowed: false,
        }
      );

      db.user.rows[0].roleIDs = ['integrations'];
      access.forget(viaKey.id);

      await expect(access.check(viaKey, 'user.created')).resolves.toEqual({
        allowed: true,
      });
    });
  });

  it('remembers the answer for a minute, then asks again', async () => {
    await access.check(endpoint, 'user.created');
    db.user.rows[0].active = false;

    await expect(access.check(endpoint, 'user.created')).resolves.toEqual({
      allowed: true,
    });

    vi.setSystemTime(Date.now() + ACCESS_CACHE_MS + 1);

    await expect(access.check(endpoint, 'user.created')).resolves.toMatchObject(
      {
        allowed: false,
      }
    );
  });

  // user.created needs CAN_GET_USER anyway; an event with its own permission
  // shows that personal data asks for both.
  describe('an event about a subscription', () => {
    beforeEach(() => {
      db.userRole.add({
        id: 'subscriptions',
        permissionIDs: ['CAN_GET_SUBSCRIPTION'],
      });
      db.user.rows[0].roleIDs = ['subscriptions'];
    });

    it('goes to a creator who may read subscriptions', async () => {
      await expect(
        access.check(endpoint, 'subscription.created')
      ).resolves.toEqual({ allowed: true });
    });

    it('is refused with personal data when the creator may not read users', async () => {
      await expect(
        access.check(
          { ...endpoint, includePersonalData: true },
          'subscription.created'
        )
      ).resolves.toEqual({
        allowed: false,
        reason: expect.stringContaining('CAN_GET_USER'),
      });
    });

    it('goes out with personal data when the creator may read both', async () => {
      db.user.rows[0].roleIDs = ['subscriptions', 'crm'];

      await expect(
        access.check(
          { ...endpoint, includePersonalData: true },
          'subscription.created'
        )
      ).resolves.toEqual({ allowed: true });
    });

    it('is refused to a creator who may only read users', async () => {
      db.user.rows[0].roleIDs = ['crm'];

      await expect(
        access.check(endpoint, 'subscription.created')
      ).resolves.toMatchObject({ allowed: false });
    });
  });
});
