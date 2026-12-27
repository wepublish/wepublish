import { SortOrder } from '@wepublish/utils/api';
import { ImageSort } from './image.model';
import { createImageOrder } from './image.service';

describe('createImageOrder', () => {
  it.each([
    [ImageSort.CreatedAt, 'createdAt'],
    [ImageSort.ModifiedAt, 'modifiedAt'],
  ])(
    'orders by %s and then by id, so that pages neither repeat nor skip one',
    (sort, field) => {
      expect(createImageOrder(sort, SortOrder.Descending)).toEqual([
        { [field]: 'desc' },
        { id: 'desc' },
      ]);
      expect(createImageOrder(sort, SortOrder.Ascending)).toEqual([
        { [field]: 'asc' },
        { id: 'asc' },
      ]);
    }
  );
});
