import {
  Field,
  InputType,
  Int,
  ObjectType,
  OmitType,
  registerEnumType,
} from '@nestjs/graphql';
import { BaseBlock } from '../base-block.model';
import { BlockType } from '../block-type.model';
import { Teaser, TeaserType } from './teaser.model';
import { Tag } from '@wepublish/tag/api';
import { GraphQLJSONObject } from 'graphql-type-json';
import { TeaserWhereInput } from './teaser-where.model';

export enum TeaserListBlockSort {
  PublishedAt = 'publishedAt',
  UpdatedAt = 'updatedAt',
  HotAndTrending = 'hotAndTrending',
}

registerEnumType(TeaserListBlockSort, {
  name: 'TeaserListBlockSort',
});

@ObjectType()
export class TeaserListBlockFilter {
  @Field(() => [String], { defaultValue: [], nullable: true })
  tags!: string[];

  @Field(() => GraphQLJSONObject, {
    nullable: true,
    description:
      'Rules in the shape of TeaserWhereInput. They must hold together with tags. Only teaser lists of articles have them.',
  })
  where?: TeaserWhereInput | null;

  @Field(() => [Tag])
  tagObjects!: Tag[];
}

@InputType()
export class TeaserListBlockFilterInput extends OmitType(
  TeaserListBlockFilter,
  ['tagObjects', 'where'] as const,
  InputType
) {
  @Field(() => TeaserWhereInput, {
    nullable: true,
    description:
      'Rules that must hold together with tags. Only teaser lists of articles accept them.',
  })
  where?: TeaserWhereInput | null;
}

@ObjectType({
  implements: () => [BaseBlock],
})
export class TeaserListBlock extends BaseBlock<BlockType.TeaserList> {
  @Field({ nullable: true })
  title?: string;

  @Field(() => TeaserType)
  teaserType!: TeaserType;
  @Field(() => Int, { nullable: true })
  take?: number;
  @Field(() => Int, { nullable: true })
  skip?: number;
  @Field(() => TeaserListBlockSort, { nullable: true })
  sort?: TeaserListBlockSort;
  @Field(() => TeaserListBlockFilter)
  filter!: TeaserListBlockFilter;

  @Field(() => [Teaser], {
    // not nullable but teaser grid/flex can be and it uses the same property,
    // so they have to be the same
    nullable: 'items',
  })
  teasers!: Array<typeof Teaser | null>;
}

@InputType()
export class TeaserListBlockInput extends OmitType(
  TeaserListBlock,
  ['teasers', 'filter', 'type'] as const,
  InputType
) {
  @Field(() => TeaserListBlockFilterInput)
  filter!: TeaserListBlockFilterInput;
}
