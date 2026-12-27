import {
  ArgsType,
  Field,
  Int,
  ObjectType,
  registerEnumType,
} from '@nestjs/graphql';
import { ArticleSort, PaginatedArticles } from '@wepublish/article/api';
import { PageSort, PaginatedPages } from '@wepublish/page/api';
import { SortOrder } from '@wepublish/utils/api';

registerEnumType(SortOrder, {
  name: 'SortOrder',
});

@ArgsType()
export class PhraseQueryArgs {
  @Field({
    description:
      'Searched in published content with German word forms; hidden articles and pages are found too.',
  })
  query!: string;

  @Field(() => Int, {
    defaultValue: 10,
    description:
      'Counts for articles and for pages each. At most 100: a higher number is cut to 100 without an error.',
  })
  take!: number;

  @Field(() => Int, { defaultValue: 0 })
  skip!: number;

  @Field(() => PageSort, { defaultValue: PageSort.PublishedAt })
  pageSort!: PageSort;

  @Field(() => ArticleSort, { defaultValue: ArticleSort.PublishedAt })
  articleSort!: ArticleSort;

  @Field(() => SortOrder, { defaultValue: SortOrder.Descending })
  order!: SortOrder;
}

@ObjectType()
export class Phrase {
  @Field(() => PaginatedPages)
  pages!: PaginatedPages;

  @Field(() => PaginatedArticles)
  articles!: PaginatedArticles;
}
