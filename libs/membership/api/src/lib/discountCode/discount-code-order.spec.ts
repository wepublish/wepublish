import { SortOrder } from '@wepublish/utils/api';
import { DiscountCodesort } from './discountCode.model';
import { DiscountCodeService } from './discountCode.service';

describe('DiscountCodeService.getDiscountCodes', () => {
  it.each([
    [DiscountCodesort.CreatedAt, 'createdAt'],
    [DiscountCodesort.ModifiedAt, 'modifiedAt'],
    [DiscountCodesort.Discount, 'discountPercent'],
  ])(
    'orders by %s and then by id, so that pages neither repeat nor skip one',
    async (sort, field) => {
      const findMany = vi.fn().mockResolvedValue([]);
      const service = new DiscountCodeService({
        discountCode: { count: vi.fn().mockResolvedValue(0), findMany },
      } as any);
      Object.assign(service, {
        __DATALOADER__DiscountCodeDataloader: { prime: vi.fn() },
      });

      await service.getDiscountCodes({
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
