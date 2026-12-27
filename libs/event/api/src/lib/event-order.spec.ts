import { SortOrder } from '@wepublish/utils/api';
import { EventSort } from './event.model';
import { createEventOrder } from './event.service';

describe('createEventOrder', () => {
  it.each([
    [EventSort.CreatedAt, 'createdAt'],
    [EventSort.ModifiedAt, 'modifiedAt'],
    [EventSort.StartsAt, 'startsAt'],
    [EventSort.EndsAt, 'endsAt'],
  ])(
    'orders by %s and then by id, so that pages neither repeat nor skip one',
    (sort, field) => {
      expect(createEventOrder(sort, SortOrder.Descending)).toEqual([
        { [field]: 'desc' },
        { id: 'desc' },
      ]);
      expect(createEventOrder(sort, SortOrder.Ascending)).toEqual([
        { [field]: 'asc' },
        { id: 'asc' },
      ]);
    }
  );
});
