import { Prisma } from '@prisma/client';
import { compileTagsWhere } from '@wepublish/tag/api';
import {
  compileIdWhere,
  defineWhere,
  IdFilter,
  LogicalWhereOf,
  RelatedIdsFilter,
} from '@wepublish/utils/api';

export type ArticleWhereFields = {
  id?: IdFilter | null;
  tags?: RelatedIdsFilter | null;
};

export type ArticleWhere = LogicalWhereOf<ArticleWhereFields>;

export const compileArticleWhere = defineWhere<
  ArticleWhereFields,
  Prisma.ArticleWhereInput
>(
  {
    id: compileIdWhere,
    tags: compileTagsWhere,
  },
  { nothing: { id: { in: [] } } }
);
