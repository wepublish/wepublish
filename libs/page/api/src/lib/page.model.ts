import {
  ArgsType,
  Field,
  InputType,
  Int,
  IntersectionType,
  ObjectType,
  OmitType,
  PartialType,
  PickType,
  registerEnumType,
} from '@nestjs/graphql';
import { Image } from '@wepublish/image/api';
import { Tag } from '@wepublish/tag/api';
import {
  CURSOR_ID_DESCRIPTION,
  DateFilter,
  PaginatedType,
  SortOrder,
  TAKE_DESCRIPTION,
} from '@wepublish/utils/api';
import { Property, PropertyInput } from '@wepublish/property/api';
import {
  BlockContent,
  BlockContentInput,
  BlockPatchInput,
  HasBlockContent,
} from '@wepublish/block-content/api';
import { HasOptionalUserLc, User } from '@wepublish/user/api';

export enum PageSort {
  CreatedAt = 'CreatedAt',
  ModifiedAt = 'ModifiedAt',
  PublishedAt = 'PublishedAt',
}

registerEnumType(SortOrder, {
  name: 'SortOrder',
});

registerEnumType(PageSort, {
  name: 'PageSort',
  valuesMap: {
    ModifiedAt: { description: 'Last change of any kind, also a saved draft.' },
    PublishedAt: {
      description:
        'Those without a date come first when descending, last when ascending.',
    },
  },
});

@ObjectType({
  implements: () => [HasBlockContent, HasOptionalUserLc],
})
export class PageRevision implements HasBlockContent, HasOptionalUserLc {
  blocks!: Array<typeof BlockContent>;

  // The user who created this revision. `userId` is populated from the DB row;
  // `user` is resolved by the global HasOptionalUserLc resolver.
  userId?: string;
  user?: User;

  @Field()
  id!: string;

  @Field()
  createdAt!: Date;

  @Field({
    nullable: true,
    description: 'When this revision went or goes live; null for a draft.',
  })
  publishedAt?: Date;

  @Field({
    nullable: true,
    description:
      'Set when an unpublished draft was replaced or the revision was taken offline.',
  })
  archivedAt?: Date;

  @Field({
    nullable: true,
    description:
      'For lists and search engines. The page itself shows only blocks.',
  })
  title?: string;

  @Field({
    nullable: true,
    description:
      'For lists and search engines. The page itself shows only blocks.',
  })
  description?: string;

  @Field({
    nullable: true,
    description:
      'The standard website does not use it; search engines get title.',
  })
  seoTitle?: string;

  @Field({
    nullable: true,
    description:
      'The standard website does not use it; search engines get socialMediaDescription, then description.',
  })
  seoDescription?: string;

  @Field({
    nullable: true,
    description: 'For teasers and sharing. The page itself shows only blocks.',
  })
  imageID?: string;

  @Field(() => Image, { nullable: true })
  image?: Image;

  @Field(() => [Property])
  properties!: Property[];

  @Field({
    nullable: true,
    description: 'Title when shared. If empty, title is used.',
  })
  socialMediaTitle?: string;

  @Field({
    nullable: true,
    description:
      'Text when shared and for search engines. If empty, description is used.',
  })
  socialMediaDescription?: string;

  @Field({
    nullable: true,
    description: 'Image when shared. If empty, the image of the page is used.',
  })
  socialMediaImageID?: string;

  @Field(() => Image, { nullable: true })
  socialMediaImage?: Image;
}

@ObjectType()
export class Page {
  @Field()
  id!: string;

  @Field()
  createdAt!: Date;

  @Field({ description: 'Last change of any kind, also a saved draft.' })
  modifiedAt!: Date;

  @Field({ nullable: true })
  slug?: string;

  @Field({
    description:
      'Left out of page lists and search engines; the URL still works.',
  })
  hidden!: boolean;

  @Field({ description: 'Shows the page without the navigation.' })
  hideHeader!: boolean;

  @Field({ description: 'Shows the page without the footer.' })
  hideFooter!: boolean;

  @Field({
    nullable: true,
    description:
      'First publication, in the future if scheduled. Stays when a newer revision goes live; null if not published.',
  })
  publishedAt?: Date;

  @Field({ description: 'Also filled in when it is not published.' })
  url!: string;

  @Field({
    description:
      'Shows the newest draft on the website, to users with the permission CAN_PREVIEW only.',
  })
  previewUrl!: string;

  @Field(() => PageRevision, {
    nullable: true,
    description:
      'The newest revision that is neither published, scheduled nor archived, so the changes that are not live yet. Null if there are none. Does not depend on preview.',
  })
  draft?: PageRevision;

  @Field(() => PageRevision, {
    nullable: true,
    description:
      'The newest revision that is scheduled to go live in the future. Null if none is scheduled. Does not depend on preview.',
  })
  pending?: PageRevision;

  @Field(() => PageRevision, {
    nullable: true,
    description:
      'The revision that is live, the one readers see. Null if the page is not published.',
  })
  published?: PageRevision;

  @Field(() => PageRevision, {
    description:
      'The newest revision this request may see. With preview (permission CAN_PREVIEW and the `preview` request header): the draft, else the pending, else the published one. Without preview only the published one, and asking for it on a page that is not published is an error; use draft or pending there.',
  })
  latest!: PageRevision;

  @Field(() => [Tag])
  tags!: Tag[];
}

@ObjectType()
export class PaginatedPages extends PaginatedType(Page) {}

@ObjectType()
export class PaginatedPageRevisions extends PaginatedType(PageRevision) {}

@InputType()
export class PageRevisionFilter {
  @Field({ nullable: true, description: 'Who created the revision.' })
  userId?: string;
}

@ArgsType()
export class PageRevisionListArgs {
  @Field()
  pageId!: string;

  @Field(() => PageRevisionFilter, { nullable: true })
  filter?: PageRevisionFilter;

  @Field(() => SortOrder, {
    nullable: true,
    defaultValue: SortOrder.Descending,
  })
  order?: SortOrder;

  @Field(() => Int, {
    nullable: true,
    defaultValue: 10,
    description: TAKE_DESCRIPTION,
  })
  take?: number;

  @Field(() => Int, { nullable: true, defaultValue: 0 })
  skip?: number;

  @Field({ nullable: true, description: CURSOR_ID_DESCRIPTION })
  cursorId?: string;
}

@ArgsType()
export class CreatePageInput extends OmitType(
  PageRevision,
  [
    'id',
    'createdAt',
    'publishedAt',
    'archivedAt',
    'userId',
    'user',
    'image',
    'socialMediaImage',
    'blocks',
    'properties',
  ] as const,
  ArgsType
) {
  @Field({ nullable: true })
  slug?: string;

  @Field({
    description:
      'Left out of page lists and search engines; the URL still works.',
  })
  hidden!: boolean;

  @Field({
    defaultValue: false,
    description: 'Shows the page without the navigation.',
  })
  hideHeader?: boolean;

  @Field({
    defaultValue: false,
    description: 'Shows the page without the footer.',
  })
  hideFooter?: boolean;

  @Field(() => [BlockContentInput])
  blocks!: BlockContentInput[];

  @Field(() => [String])
  tagIds!: string[];

  @Field(() => [PropertyInput])
  properties!: PropertyInput[];
}

@InputType()
export class PageTemplateMetadataInput extends OmitType(
  CreatePageInput,
  ['blocks', 'slug'] as const,
  InputType
) {}

@ObjectType()
export class PageTemplateMetadata extends IntersectionType(
  PickType(
    PageRevision,
    [
      'title',
      'description',
      'seoTitle',
      'seoDescription',
      'imageID',
      'image',
      'properties',
      'socialMediaTitle',
      'socialMediaDescription',
      'socialMediaImageID',
      'socialMediaImage',
    ] as const,
    ObjectType
  ),
  PickType(
    Page,
    ['hidden', 'hideHeader', 'hideFooter', 'tags'] as const,
    ObjectType
  )
) {}

@ArgsType()
export class UpdatePageInput extends CreatePageInput {
  @Field()
  id!: string;

  @Field({
    nullable: true,
    description:
      'The id of the revision these values were read from (latest.id). Fails with a conflict if somebody saved a newer one in the meantime; left out, the update replaces whatever is newest.',
  })
  baseRevisionId?: string;
}

@ArgsType()
export class PatchPageInput extends PartialType(CreatePageInput, {
  decorator: ArgsType,
  omitDefaultValues: true,
}) {
  @Field()
  id!: string;

  @Field({
    nullable: true,
    description:
      'The id of the revision the change is based on. Fails if a newer one was saved in the meantime.',
  })
  baseRevisionId?: string;

  @Field(() => [BlockPatchInput], {
    nullable: true,
    description:
      'Instead of blocks: the new list of blocks, where `keep` takes over a stored one unchanged. A block that is not in the list is removed. Needs baseRevisionId.',
  })
  blockPatch?: BlockPatchInput[];
}

@InputType()
export class PageFilter {
  @Field({
    nullable: true,
    description:
      'Part of the title, case-insensitive. Also matches old revisions unless published, draft or pending is true.',
  })
  title?: string;
  @Field({
    nullable: true,
    description:
      'Part of the description. Searches the same revisions as title.',
  })
  description?: string;
  @Field({ nullable: true, description: 'Part of the slug, case-insensitive.' })
  slug?: string;

  @Field({
    nullable: true,
    description:
      'A condition on publishedAt; only its comparison sets the direction.',
  })
  publicationDateFrom?: DateFilter;
  @Field({
    nullable: true,
    description: 'A second condition on publishedAt; both must hold.',
  })
  publicationDateTo?: DateFilter;

  @Field({
    nullable: true,
    description: 'Hidden pages are left out unless this is true.',
  })
  includeHidden?: boolean;

  @Field({
    nullable: true,
    description:
      'true: has a draft. false does not mean without one. Combined by OR with published and pending.',
  })
  draft?: boolean;
  @Field({
    nullable: true,
    description:
      'true: live now. false: only scheduled ones, not those never published. OR with draft and pending.',
  })
  published?: boolean;
  @Field({
    nullable: true,
    description:
      'true: scheduled. false does not mean nothing is scheduled. Combined by OR with draft and published.',
  })
  pending?: boolean;

  @Field(() => [String], {
    nullable: true,
    description: 'Tag ids; matches pages with any of them.',
  })
  tags?: string[];
}

@ArgsType()
export class PageListArgs {
  @Field(() => PageFilter, { nullable: true })
  filter?: PageFilter;

  @Field(() => PageSort, { nullable: true, defaultValue: PageSort.PublishedAt })
  sort?: PageSort;

  @Field(() => SortOrder, {
    nullable: true,
    defaultValue: SortOrder.Descending,
  })
  order?: SortOrder;

  @Field(() => Int, {
    nullable: true,
    defaultValue: 10,
    description: TAKE_DESCRIPTION,
  })
  take?: number;

  @Field(() => Int, { nullable: true, defaultValue: 0 })
  skip?: number;

  @Field({ nullable: true, description: CURSOR_ID_DESCRIPTION })
  cursorId?: string;
}
