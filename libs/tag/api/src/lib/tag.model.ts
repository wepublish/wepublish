import {
  ArgsType,
  Field,
  InputType,
  Int,
  ObjectType,
  PartialType,
  PickType,
  registerEnumType,
} from '@nestjs/graphql';
import { TagType } from '@prisma/client';
import type { RichtextJSONDocument } from '@wepublish/richtext';
import { GraphQLRichText } from '@wepublish/richtext/api';
import {
  CURSOR_ID_DESCRIPTION,
  PaginatedType,
  SortOrder,
  TAKE_DESCRIPTION,
} from '@wepublish/utils/api';
import { ColorScalar } from '@wepublish/utils/api';

@ObjectType()
export class Tag {
  @Field()
  id!: string;

  @Field(() => String, {
    nullable: true,
    description: 'The name, unique per type.',
  })
  tag?: string;

  @Field(() => TagType)
  type!: TagType;

  @Field({
    defaultValue: false,
    description:
      'Shown above the title in teasers of articles without a preTitle.',
  })
  main!: boolean;

  @Field(() => GraphQLRichText, { nullable: true })
  description?: RichtextJSONDocument;

  @Field({
    description:
      'The page with the tagged articles. Usually empty for every type but Article.',
  })
  url!: string;

  @Field(() => ColorScalar, { nullable: true })
  color?: string;
}

@InputType()
export class TagFilter {
  @Field(() => String, {
    nullable: true,
    description: 'Part of the name, case-insensitive.',
  })
  tag?: string;

  @Field(() => TagType, { nullable: true })
  type?: TagType;

  @Field(() => [String], {
    nullable: true,
    description: 'Exact names, not ids; matches any of them, case-insensitive.',
  })
  tags?: string[];
}

registerEnumType(TagType, {
  name: 'TagType',
  description: 'What the tag is for. The same name can exist once per type.',
});

export enum TagSort {
  CreatedAt = 'CreatedAt',
  ModifiedAt = 'ModifiedAt',
  Tag = 'Tag',
}

registerEnumType(TagSort, {
  name: 'TagSort',
});

@ObjectType()
export class PaginatedTags extends PaginatedType(Tag) {}

@ArgsType()
export class TagListArgs {
  @Field(() => String, { nullable: true, description: CURSOR_ID_DESCRIPTION })
  cursorId?: string;

  @Field(() => Int, { defaultValue: 10, description: TAKE_DESCRIPTION })
  take?: number;

  @Field(() => Int, { defaultValue: 0, description: 'Number of items to skip' })
  skip?: number;

  @Field(() => TagFilter, { nullable: true, description: 'Filter for tags' })
  filter?: TagFilter;

  @Field(() => TagSort, {
    defaultValue: TagSort.CreatedAt,
    description: 'Field to sort by',
  })
  sort?: TagSort;

  @Field(() => SortOrder, {
    defaultValue: SortOrder.Descending,
    description: 'Sort order',
    nullable: true,
  })
  order?: SortOrder;
}

@ArgsType()
export class CreateTagInput extends PickType(
  Tag,
  ['tag', 'main', 'type', 'description', 'color'] as const,
  ArgsType
) {}

@ArgsType()
export class UpdateTagInput extends PartialType(CreateTagInput, {
  decorator: ArgsType,
  omitDefaultValues: true,
}) {
  @Field()
  id!: string;
}
