import {
  ArgsType,
  Field,
  InputType,
  Int,
  ObjectType,
  OmitType,
  PartialType,
  PickType,
  registerEnumType,
} from '@nestjs/graphql';
import { GraphQLRichText } from '@wepublish/richtext/api';
import { HasImage, Image } from '@wepublish/image/api';
import { HasOptionalPeerLc, Peer } from '@wepublish/peering/api';
import {
  CURSOR_ID_DESCRIPTION,
  GraphQLSlug,
  PaginatedType,
  SortOrder,
} from '@wepublish/utils/api';
import type { RichtextJSONDocument } from '@wepublish/richtext';

@ObjectType()
export class AuthorLink {
  @Field()
  title!: string;

  @Field()
  url!: string;
}

@InputType()
export class AuthorLinkInput extends OmitType(
  AuthorLink,
  [] as const,
  InputType
) {}

@ObjectType({
  implements: () => [HasImage, HasOptionalPeerLc],
})
export class Author implements HasImage, HasOptionalPeerLc {
  @Field()
  id!: string;

  @Field(() => Date)
  createdAt!: Date;

  @Field(() => Date)
  modifiedAt!: Date;

  @Field()
  name!: string;

  @Field(() => GraphQLSlug)
  slug!: string;

  @Field({ nullable: true })
  jobTitle?: string;

  @Field(() => GraphQLRichText, { nullable: true })
  bio?: RichtextJSONDocument;

  @Field({ description: 'Not shown on the page of an article.' })
  hideOnArticle!: boolean;

  @Field({ description: 'Not shown in article teasers.' })
  hideOnTeaser!: boolean;

  @Field({ description: 'Not shown in the list of authors on the website.' })
  hideOnTeam!: boolean;

  imageID?: string;
  image?: Image;
  peerId?: string;
  peer?: Peer;
}

@InputType()
export class AuthorFilter {
  @Field({ nullable: true, description: 'Part of the name, case-insensitive.' })
  name?: string;

  @Field(() => [String], {
    nullable: true,
    description: 'Matches authors with any of these tags.',
  })
  tagIds?: string[];

  @Field({ nullable: true })
  hideOnTeam?: boolean;
}

export enum AuthorSort {
  CreatedAt = 'createdAt',
  ModifiedAt = 'modifiedAt',
  Name = 'name',
}

registerEnumType(AuthorSort, {
  name: 'AuthorSort',
  description: 'Sorting options for authors',
});

@ArgsType()
export class AuthorListArgs {
  @Field(() => AuthorFilter, { nullable: true })
  filter?: AuthorFilter;

  @Field(() => AuthorSort, {
    nullable: true,
    defaultValue: AuthorSort.ModifiedAt,
  })
  sort?: AuthorSort;

  @Field(() => SortOrder, {
    nullable: true,
    defaultValue: SortOrder.Descending,
  })
  order?: SortOrder;

  @Field({ nullable: true, description: CURSOR_ID_DESCRIPTION })
  cursorId?: string;

  @Field(() => Int, { nullable: true })
  skip?: number;

  @Field(() => Int, {
    nullable: true,
    description:
      '10 if left out. At most 100: a higher number is cut to 100 without an error.',
  })
  take?: number;
}

@ArgsType()
export class AuthorArgs {
  @Field({ nullable: true })
  id?: string;

  @Field({ nullable: true })
  slug?: string;
}

@ObjectType()
export class PaginatedAuthors extends PaginatedType(Author) {}

@ArgsType()
export class CreateAuthorInput extends PickType(
  Author,
  [
    'slug',
    'name',
    'jobTitle',
    'bio',
    'hideOnArticle',
    'hideOnTeam',
    'hideOnTeaser',
  ] as const,
  ArgsType
) {
  @Field(() => [String], {
    description:
      'Ids of tags of type Author; a tag of another type is refused unless the author already has it. On updateAuthor it replaces all tags; left out, they stay.',
  })
  tagIds!: string[];

  @Field(() => [AuthorLinkInput], {
    description: 'On updateAuthor it replaces all links; left out, they stay.',
  })
  links!: AuthorLinkInput[];

  @Field({ nullable: true })
  imageID?: string;
}

@ArgsType()
export class UpdateAuthorInput extends PartialType(
  CreateAuthorInput,
  ArgsType
) {
  @Field()
  id!: string;
}
