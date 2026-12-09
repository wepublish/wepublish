import { BadRequestException } from '@nestjs/common';
import { Field, InputType } from '@nestjs/graphql';
import {
  assertWhereWithinLimits,
  IdFilter,
  LogicalWhere,
  LogicalWhereOf,
  RelatedIdsFilter,
} from '@wepublish/utils/api';
import { TeaserType } from './teaser.model';

@InputType({ isAbstract: true })
export class TeaserWhereFields {
  @Field(() => IdFilter, {
    nullable: true,
    description: 'The id of the article.',
  })
  id?: IdFilter | null;

  @Field(() => RelatedIdsFilter, {
    nullable: true,
    description: 'The tags of the article.',
  })
  tags?: RelatedIdsFilter | null;
}

export const TeaserWhereInput = LogicalWhere(
  TeaserWhereFields,
  'TeaserWhereInput'
);
export type TeaserWhereInput = LogicalWhereOf<TeaserWhereFields>;

export const TEASER_RULES_ONLY_FOR_ARTICLES =
  'Filter rules only apply to teaser lists of articles.';

export const assertValidTeaserListRules = (
  teaserType: TeaserType | null | undefined,
  where: TeaserWhereInput | null | undefined
) => {
  if (!where) {
    return;
  }

  if (teaserType !== TeaserType.Article) {
    throw new BadRequestException(TEASER_RULES_ONLY_FOR_ARTICLES);
  }

  assertWhereWithinLimits(where);
};
