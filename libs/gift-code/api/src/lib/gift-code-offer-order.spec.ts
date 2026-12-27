import { SortOrder } from '@wepublish/utils/api';
import { GiftCodeOfferSort } from './gift-code-offer.model';
import { GiftCodeOfferService } from './gift-code-offer.service';

describe('GiftCodeOfferService.getOffers', () => {
  it.each([
    [GiftCodeOfferSort.CreatedAt, 'createdAt'],
    [GiftCodeOfferSort.ModifiedAt, 'modifiedAt'],
    [GiftCodeOfferSort.Name, 'name'],
  ])(
    'orders by %s and then by id, so that pages neither repeat nor skip one',
    async (sort, field) => {
      const findMany = vi.fn().mockResolvedValue([]);
      const service = new GiftCodeOfferService(
        {
          giftCodeOffer: { count: vi.fn().mockResolvedValue(0), findMany },
        } as any,
        {} as any,
        {} as any
      );

      await service.getOffers({ sort, order: SortOrder.Descending } as any);

      expect(findMany.mock.calls[0][0].orderBy).toEqual([
        { [field]: 'desc' },
        { id: 'desc' },
      ]);
    }
  );
});
