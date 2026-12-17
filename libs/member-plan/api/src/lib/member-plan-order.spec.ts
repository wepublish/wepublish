import { SortOrder } from '@wepublish/utils/api';
import { MemberPlanSort } from './member-plan.model';
import { createMemberPlanOrder } from './member-plan.service';

describe('createMemberPlanOrder', () => {
  it.each([
    [MemberPlanSort.CreatedAt, 'createdAt'],
    [MemberPlanSort.ModifiedAt, 'modifiedAt'],
  ])(
    'orders by %s and then by id, so that pages neither repeat nor skip one',
    (sort, field) => {
      expect(createMemberPlanOrder(sort, SortOrder.Descending)).toEqual([
        { [field]: 'desc' },
        { id: 'desc' },
      ]);
      expect(createMemberPlanOrder(sort, SortOrder.Ascending)).toEqual([
        { [field]: 'asc' },
        { id: 'asc' },
      ]);
    }
  );
});
