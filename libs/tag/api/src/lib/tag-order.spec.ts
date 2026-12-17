import { SortOrder } from '@wepublish/utils/api';
import { TagSort } from './tag.model';
import { TagService } from './tag.service';

describe('TagService.getTags', () => {
  it.each([
    [TagSort.CreatedAt, 'createdAt'],
    [TagSort.ModifiedAt, 'modifiedAt'],
    [TagSort.Tag, 'tag'],
  ])(
    'orders by %s and then by id, so that pages neither repeat nor skip one',
    async (sort, field) => {
      const findMany = vi.fn().mockResolvedValue([]);
      const service = new TagService(
        { tag: { count: vi.fn().mockResolvedValue(0), findMany } } as any,
        {} as any
      );
      Object.assign(service, {
        __DATALOADER__TagDataloader: { prime: vi.fn() },
      });

      await service.getTags({ sort, order: SortOrder.Ascending } as any);

      expect(findMany.mock.calls[0][0].orderBy).toEqual([
        { [field]: 'asc' },
        { id: 'asc' },
      ]);
    }
  );
});
