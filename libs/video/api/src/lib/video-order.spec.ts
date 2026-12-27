import { SortOrder } from '@wepublish/utils/api';
import { VideoSort } from './video.model';
import { createVideoOrder } from './video.service';

describe('createVideoOrder', () => {
  it.each([
    [VideoSort.CreatedAt, 'createdAt'],
    [VideoSort.ModifiedAt, 'modifiedAt'],
  ])(
    'orders by %s and then by id, so that pages neither repeat nor skip one',
    (sort, field) => {
      expect(createVideoOrder(sort, SortOrder.Descending)).toEqual([
        { [field]: 'desc' },
        { id: 'desc' },
      ]);
      expect(createVideoOrder(sort, SortOrder.Ascending)).toEqual([
        { [field]: 'asc' },
        { id: 'asc' },
      ]);
    }
  );
});
