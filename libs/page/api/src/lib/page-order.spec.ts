import { SortOrder } from '@wepublish/utils/api';
import { PageSort } from './page.model';
import { createPageOrder } from './page.service';

describe('createPageOrder', () => {
  it.each([
    [PageSort.CreatedAt, 'createdAt'],
    [PageSort.ModifiedAt, 'modifiedAt'],
    [PageSort.PublishedAt, 'publishedAt'],
  ])(
    'orders by %s and then by id, so that pages neither repeat nor skip one',
    (sort, field) => {
      expect(createPageOrder(sort, SortOrder.Descending)).toEqual([
        { [field]: 'desc' },
        { id: 'desc' },
      ]);
      expect(createPageOrder(sort, SortOrder.Ascending)).toEqual([
        { [field]: 'asc' },
        { id: 'asc' },
      ]);
    }
  );
});
