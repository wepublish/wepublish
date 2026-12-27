import { SortOrder } from '@wepublish/utils/api';
import { UserSort } from './user.model';
import { createUserOrder } from './user.service';

describe('createUserOrder', () => {
  it.each([
    [UserSort.CreatedAt, 'createdAt'],
    [UserSort.ModifiedAt, 'modifiedAt'],
    [UserSort.Name, 'name'],
    [UserSort.FirstName, 'firstName'],
    [UserSort.PrintIssuesOwed, 'createdAt'],
  ])(
    'orders by %s and then by id, so that pages neither repeat nor skip one',
    (sort, field) => {
      expect(createUserOrder(sort, SortOrder.Descending)).toEqual([
        { [field]: 'desc' },
        { id: 'desc' },
      ]);
      expect(createUserOrder(sort, SortOrder.Ascending)).toEqual([
        { [field]: 'asc' },
        { id: 'asc' },
      ]);
    }
  );
});
