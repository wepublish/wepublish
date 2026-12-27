import { SortOrder } from '@wepublish/utils/api';
import { UserRoleSort } from './user-role.model';
import { createUserRoleOrder } from './user-role.service';

describe('createUserRoleOrder', () => {
  it.each([
    [UserRoleSort.CreatedAt, 'createdAt'],
    [UserRoleSort.ModifiedAt, 'modifiedAt'],
  ])(
    'orders by %s and then by id, so that pages neither repeat nor skip one',
    (sort, field) => {
      expect(createUserRoleOrder(sort, SortOrder.Descending)).toEqual([
        { [field]: 'desc' },
        { id: 'desc' },
      ]);
      expect(createUserRoleOrder(sort, SortOrder.Ascending)).toEqual([
        { [field]: 'asc' },
        { id: 'asc' },
      ]);
    }
  );
});
