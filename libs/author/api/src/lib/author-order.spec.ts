import { SortOrder } from '@wepublish/utils/api';
import { AuthorSort } from './author.model';
import { AuthorService } from './author.service';

describe('AuthorService.getAuthors', () => {
  it.each([
    [AuthorSort.CreatedAt, 'createdAt'],
    [AuthorSort.ModifiedAt, 'modifiedAt'],
    [AuthorSort.Name, 'name'],
  ])(
    'orders by %s and then by id, so that pages neither repeat nor skip one',
    async (sort, field) => {
      const findMany = vi.fn().mockResolvedValue([]);
      const service = new AuthorService(
        { author: { count: vi.fn().mockResolvedValue(0), findMany } } as any,
        { invalidate: vi.fn() } as any
      );
      Object.assign(service, {
        __DATALOADER__AuthorDataloaderService: { prime: vi.fn() },
      });

      await service.getAuthors({ sort, order: SortOrder.Descending } as any);

      expect(findMany.mock.calls[0][0].orderBy).toEqual([
        { [field]: 'desc' },
        { id: 'desc' },
      ]);
    }
  );
});
