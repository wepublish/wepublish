import {
  WebhookEndpointCreatorResolver,
  WebhookNotifiableUsersResolver,
} from './webhook-endpoint-creator.resolver';

const dataloader = (user: unknown) => ({ load: vi.fn(async () => user) });

describe('WebhookEndpointCreatorResolver', () => {
  it('loads the user an endpoint sends on behalf of', async () => {
    const user = { id: 'u1', name: 'Ada Lovelace' };
    const loader = dataloader(user);

    await expect(
      new WebhookEndpointCreatorResolver(loader as never).createdBy({
        createdById: 'u1',
      } as never)
    ).resolves.toBe(user);
    expect(loader.load).toHaveBeenCalledWith('u1');
  });

  it('is nothing for an endpoint whose creator was deleted', () => {
    const loader = dataloader(null);

    expect(
      new WebhookEndpointCreatorResolver(loader as never).createdBy({
        createdById: null,
      } as never)
    ).toBeNull();
    expect(loader.load).not.toHaveBeenCalled();
  });
});

describe('who is told about a webhook endpoint', () => {
  const users = [
    { id: 'u1', name: 'Ada Lovelace' },
    { id: 'u2', name: 'Grace Hopper' },
  ];
  const loader = {
    loadMany: vi.fn(async (ids: string[]) =>
      ids.map(id => users.find(user => user.id === id) ?? null)
    ),
  };

  it('loads the users chosen for an endpoint and leaves out those who were deleted', async () => {
    await expect(
      new WebhookEndpointCreatorResolver(loader as never).notifyUsers({
        notifyUserIds: ['u2', 'deleted', 'u1'],
      } as never)
    ).resolves.toEqual([users[1], users[0]]);
  });

  it('offers the users the webhook service says can be chosen', async () => {
    const service = { notifiableUserIds: vi.fn(async () => ['u1', 'u2']) };

    await expect(
      new WebhookNotifiableUsersResolver(
        loader as never,
        service as never
      ).webhookNotifiableUsers()
    ).resolves.toEqual(users);
  });
});
