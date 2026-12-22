import { SortOrder } from '@wepublish/utils/api';
import { PollVoteSort } from './poll-vote.model';
import { createPollVoteOrder } from './poll-vote.service';

describe('createPollVoteOrder', () => {
  it.each([[PollVoteSort.CreatedAt, 'createdAt']])(
    'orders by %s and then by id, so that pages neither repeat nor skip one',
    (sort, field) => {
      expect(createPollVoteOrder(sort, SortOrder.Descending)).toEqual([
        { [field]: 'desc' },
        { id: 'desc' },
      ]);
      expect(createPollVoteOrder(sort, SortOrder.Ascending)).toEqual([
        { [field]: 'asc' },
        { id: 'asc' },
      ]);
    }
  );
});
