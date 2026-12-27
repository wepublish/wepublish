import { SortOrder } from '@wepublish/utils/api';
import { ArticleSort } from './article.model';
import { createArticleOrder } from './article.service';

describe('createArticleOrder', () => {
  it.each([
    [ArticleSort.CreatedAt, 'createdAt'],
    [ArticleSort.ModifiedAt, 'modifiedAt'],
    [ArticleSort.PublishedAt, 'publishedAt'],
  ])(
    'orders by %s and then by id, so that pages neither repeat nor skip one',
    (sort, field) => {
      expect(createArticleOrder(sort, SortOrder.Descending)).toEqual([
        { [field]: 'desc' },
        { id: 'desc' },
      ]);
      expect(createArticleOrder(sort, SortOrder.Ascending)).toEqual([
        { [field]: 'asc' },
        { id: 'asc' },
      ]);
    }
  );
});
