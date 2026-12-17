import { SortOrder } from '@wepublish/utils/api';
import { CommentSort } from './comment.model';
import { createCommentOrder } from './comment.service';

describe('createCommentOrder', () => {
  it.each([
    [CommentSort.CreatedAt, 'createdAt'],
    [CommentSort.ModifiedAt, 'modifiedAt'],
    [CommentSort.Rating, 'modifiedAt'],
  ])(
    'orders by %s and then by id, so that pages neither repeat nor skip one',
    (sort, field) => {
      expect(createCommentOrder(sort, SortOrder.Descending)).toEqual([
        { [field]: 'desc' },
        { id: 'desc' },
      ]);
      expect(createCommentOrder(sort, SortOrder.Ascending)).toEqual([
        { [field]: 'asc' },
        { id: 'asc' },
      ]);
    }
  );
});
