import { SortOrder } from '@wepublish/utils/api';
import { GoodieSort } from './goodie.model';
import { GoodieService } from './goodie.service';

describe('GoodieService.getGoodies', () => {
  it.each([
    [GoodieSort.CreatedAt, 'createdAt'],
    [GoodieSort.ModifiedAt, 'modifiedAt'],
    [GoodieSort.Name, 'name'],
  ])(
    'orders by %s and then by id, so that pages neither repeat nor skip one',
    async (sort, field) => {
      const findMany = vi.fn().mockResolvedValue([]);
      const service = new GoodieService({
        goodie: { count: vi.fn().mockResolvedValue(0), findMany },
      } as any);
      Object.assign(service, {
        __DATALOADER__GoodieDataloader: { prime: vi.fn() },
      });

      await service.getGoodies({ sort, order: SortOrder.Descending } as any);

      expect(findMany.mock.calls[0][0].orderBy).toEqual([
        { [field]: 'desc' },
        { id: 'desc' },
      ]);
    }
  );
});
