import { SortOrder } from '@wepublish/utils/api';
import { DocumentSort } from './document.model';
import { createDocumentOrder } from './document.service';

describe('createDocumentOrder', () => {
  it.each([
    [DocumentSort.CreatedAt, 'createdAt'],
    [DocumentSort.ModifiedAt, 'modifiedAt'],
  ])(
    'orders by %s and then by id, so that pages neither repeat nor skip one',
    (sort, field) => {
      expect(createDocumentOrder(sort, SortOrder.Descending)).toEqual([
        { [field]: 'desc' },
        { id: 'desc' },
      ]);
      expect(createDocumentOrder(sort, SortOrder.Ascending)).toEqual([
        { [field]: 'asc' },
        { id: 'asc' },
      ]);
    }
  );
});
