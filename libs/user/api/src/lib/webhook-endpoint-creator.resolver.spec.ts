import { WebhookEndpointCreatorResolver } from './webhook-endpoint-creator.resolver';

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
