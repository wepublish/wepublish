import { SortOrder } from '@wepublish/utils/api';
import { BlockTemplateSort } from './block-template.model';
import { BlockTemplateService } from './block-template.service';

describe('BlockTemplateService.getBlockTemplates', () => {
  it.each([
    [BlockTemplateSort.CreatedAt, 'createdAt'],
    [BlockTemplateSort.ModifiedAt, 'modifiedAt'],
    [BlockTemplateSort.Name, 'name'],
  ])(
    'orders by %s and then by id, so that pages neither repeat nor skip one',
    async (sort, field) => {
      const findMany = vi.fn().mockResolvedValue([]);
      const service = new BlockTemplateService(
        {
          blockTemplate: { count: vi.fn().mockResolvedValue(0), findMany },
        } as any,
        {} as any
      );
      Object.assign(service, {
        __DATALOADER__BlockTemplateDataloaderService: { prime: vi.fn() },
      });

      await service.getBlockTemplates({
        sort,
        order: SortOrder.Descending,
      } as any);

      expect(findMany.mock.calls[0][0].orderBy).toEqual([
        { [field]: 'desc' },
        { id: 'desc' },
      ]);
    }
  );
});
