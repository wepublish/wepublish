import { SortOrder } from '@wepublish/utils/api';
import { PollSort } from './poll.model';
import { createPollOrder } from './poll.service';

describe('createPollOrder', () => {
  it.each([
    [PollSort.CreatedAt, 'createdAt'],
    [PollSort.ModifiedAt, 'modifiedAt'],
    [PollSort.OpensAt, 'opensAt'],
  ])(
    'orders by %s and then by id, so that pages neither repeat nor skip one',
    (sort, field) => {
      expect(createPollOrder(sort, SortOrder.Descending)).toEqual([
        { [field]: 'desc' },
        { id: 'desc' },
      ]);
      expect(createPollOrder(sort, SortOrder.Ascending)).toEqual([
        { [field]: 'asc' },
        { id: 'asc' },
      ]);
    }
  );
});
