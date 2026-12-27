import { SortOrder } from '@wepublish/utils/api';
import { SubscriptionSort } from './subscription.model';
import { createSubscriptionOrder } from './subscription.service';

describe('createSubscriptionOrder', () => {
  it.each([
    [SubscriptionSort.CreatedAt, 'createdAt'],
    [SubscriptionSort.ModifiedAt, 'modifiedAt'],
  ])(
    'orders by %s and then by id, so that pages neither repeat nor skip one',
    (sort, field) => {
      expect(createSubscriptionOrder(sort, SortOrder.Descending)).toEqual([
        { [field]: 'desc' },
        { id: 'desc' },
      ]);
      expect(createSubscriptionOrder(sort, SortOrder.Ascending)).toEqual([
        { [field]: 'asc' },
        { id: 'asc' },
      ]);
    }
  );
});
