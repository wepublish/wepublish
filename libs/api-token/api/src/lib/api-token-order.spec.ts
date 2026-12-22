import { SortOrder } from '@wepublish/utils/api';
import { ApiTokenSort } from './api-token.model';
import { ApiTokenService, createApiTokenOrder } from './api-token.service';

describe('createApiTokenOrder', () => {
  it.each([
    [ApiTokenSort.CreatedAt, 'createdAt'],
    [ApiTokenSort.LastUsedAt, 'lastUsedAt'],
    [ApiTokenSort.Name, 'name'],
    [ApiTokenSort.ExpiresAt, 'expiresAt'],
  ])(
    'orders by %s and then by id, so that pages neither repeat nor skip one',
    (sort, field) => {
      expect(createApiTokenOrder(sort, SortOrder.Descending)).toEqual([
        { [field]: 'desc' },
        { id: 'desc' },
      ]);
      expect(createApiTokenOrder(sort, SortOrder.Ascending)).toEqual([
        { [field]: 'asc' },
        { id: 'asc' },
      ]);
    }
  );

  it('ends the status and owner orders with the id', () => {
    expect(
      createApiTokenOrder(ApiTokenSort.Status, SortOrder.Ascending)
    ).toEqual([
      { revokedAt: { sort: 'asc', nulls: 'first' } },
      { expiresAt: 'desc' },
      { id: 'asc' },
    ]);
    expect(
      createApiTokenOrder(ApiTokenSort.Owner, SortOrder.Descending)
    ).toEqual([
      { createdBy: { name: 'desc' } },
      { createdBy: { firstName: 'desc' } },
      { id: 'desc' },
    ]);
  });

  it('loads keys with as many permissions in a fixed order', async () => {
    const findMany = vi.fn().mockResolvedValue([]);
    const service = new ApiTokenService({
      apiToken: { count: vi.fn().mockResolvedValue(0), findMany },
    } as any);

    await service.getApiTokens(
      { sort: ApiTokenSort.ScopeCount, order: SortOrder.Ascending },
      { userId: 'u1', canSeeAll: true }
    );

    expect(findMany.mock.calls[0][0].orderBy).toEqual([
      { createdAt: 'desc' },
      { id: 'desc' },
    ]);
  });
});
