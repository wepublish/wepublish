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
import { Author } from '@wepublish/author/api';
import { Tag } from '@wepublish/tag/api';
import {
  CURSOR_ID_DESCRIPTION,
  DateFilter,
  PaginatedType,
  SortOrder,
  TAKE_DESCRIPTION,
} from '@wepublish/utils/api';
import {
  BlockContent,
  BlockContentInput,
  BlockPatchInput,
  HasBlockContent,
} from '@wepublish/block-content/api';
import { HasOptionalPeerLc, Peer } from '@wepublish/peering/api';
import { TrackingPixel } from '@wepublish/tracking-pixel/api';
import { HasOptionalPaywall, Paywall } from '@wepublish/paywall/api';
import { Property, PropertyInput } from '@wepublish/property/api';
import { HasOptionalUserLc, User } from '@wepublish/user/api';

export enum ArticleSort {
  CreatedAt = 'CreatedAt',
  ModifiedAt = 'ModifiedAt',
  PublishedAt = 'PublishedAt',
}

registerEnumType(SortOrder, {
  name: 'SortOrder',
});

registerEnumType(ArticleSort, {
  name: 'ArticleSort',
  valuesMap: {
    ModifiedAt: {
      description: 'Last change of any kind, also a saved draft or a like.',
    },
    PublishedAt: {
      description:
        'Those without a date come first when descending, last when ascending.',
    },
  },
});

@ObjectType()
export class ArticleRevisionAuthor {
  @Field(() => Author)
  author!: Author;

  @Field({
    nullable: true,
    description:
      'What the person did here, for example photos; shown in brackets after the name.',
  })
  role?: string;
}

@InputType()
export class ArticleRevisionAuthorInput {
  @Field()
  authorId!: string;

  @Field({
    nullable: true,
    description:
      'What the person did here, for example photos; shown in brackets after the name.',
  })
  role?: string;
}

@ObjectType({
  implements: () => [HasBlockContent, HasOptionalUserLc],
})
export class ArticleRevision implements HasBlockContent, HasOptionalUserLc {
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
      'Shown above the title in teasers. If empty, the main tag is shown there.',
  })
  preTitle?: string;
  @Field({
    nullable: true,
    description:
      'For teasers, lists and SEO. The article page shows the title block in blocks instead.',
  })
  title?: string;
  @Field({
    nullable: true,
    description:
      'For teasers, lists and SEO. The article page shows only blocks.',
  })
  lead?: string;

  @Field({
    nullable: true,
    description: 'For teasers and sharing. The article page shows only blocks.',
  })
  imageID?: string;
  @Field(() => Image, { nullable: true })
  image?: Image;

  @Field(() => [ArticleRevisionAuthor])
  authors!: ArticleRevisionAuthor[];

  @Field({
    nullable: true,
    description:
      'Only for articles that first appeared elsewhere: the address of the original, for search engines.',
  })
  canonicalUrl?: string;

  @Field({
    description:
      'Hides the authors in teasers; the article page still shows them.',
  })
  hideAuthor!: boolean;

  @Field({
    description:
      'A mark for breaking news; the standard website does not show it.',
  })
  breaking!: boolean;
  @Field(() => [Property])
  properties!: Property[];

  @Field({
    nullable: true,
    description: 'Title for search engines. If empty, title is used.',
  })
  seoTitle?: string;
  @Field({
    nullable: true,
    description: 'Description for search engines. If empty, lead is used.',
  })
  seoDescription?: string;
  @Field({
    nullable: true,
    description:
      'Title when shared. If empty, seoTitle and then title are used.',
  })
  socialMediaTitle?: string;
  @Field({
    nullable: true,
    description:
      'Text when shared. If empty, seoDescription and then lead are used.',
  })
  socialMediaDescription?: string;
  @Field(() => [Author])
  socialMediaAuthors!: Author[];
  @Field({
    nullable: true,
    description:
      'Image when shared. If empty, the image of the article is used.',
  })
  socialMediaImageID?: string;
  @Field(() => Image, { nullable: true })
  socialMediaImage?: Image;
}

@ObjectType({
  implements: () => [HasOptionalPeerLc, HasOptionalPaywall],
})
export class Article implements HasOptionalPeerLc, HasOptionalPaywall {
  @Field()
  id!: string;

  @Field()
  createdAt!: Date;

  @Field({
    description: 'Last change of any kind, also a saved draft or a like.',
  })
  modifiedAt!: Date;

  @Field({
    nullable: true,
    description:
      'Last part of the URL, in lower case. Duplicates are not refused.',
  })
  slug?: string;

  @Field(() => Int, {
    description:
      'Likes from readers; a reader who takes a like back lowers it again, never below 0.',
  })
  likes!: number;

  @Field({ description: 'Also filled in when it is not published.' })
  url!: string;

  @Field({
    description:
      'Shows the newest draft on the website, to users with the permission CAN_PREVIEW only.',
  })
  previewUrl!: string;

  @Field({
    nullable: true,
    description:
      'First publication, in the future if scheduled. Stays when a newer revision goes live; null if not published.',
  })
  publishedAt?: Date;

  @Field({ description: 'Offered to peers for import.' })
  shared!: boolean;

  @Field({
    description:
      'Left out of article lists and the sitemap; the URL still works.',
  })
  hidden!: boolean;

  @Field({
    description:
      'Hides the comment section on the website, existing comments included.',
  })
  disableComments!: boolean;

  @Field(() => ArticleRevision, {
    nullable: true,
    description:
      'The newest revision that is neither published, scheduled nor archived, so the changes that are not live yet. Null if there are none. Does not depend on preview.',
  })
  draft?: ArticleRevision;

  @Field(() => ArticleRevision, {
    nullable: true,
    description:
      'The newest revision that is scheduled to go live in the future. Null if none is scheduled. Does not depend on preview.',
  })
  pending?: ArticleRevision;

  @Field(() => ArticleRevision, {
    nullable: true,
    description:
      'The revision that is live, the one readers see. Null if the article is not published.',
  })
  published?: ArticleRevision;

  @Field(() => ArticleRevision, {
    description:
      'The newest revision this request may see. With preview (permission CAN_PREVIEW and the `preview` request header): the draft, else the pending, else the published one. Without preview never the draft: the published one, else the pending one if the setting showPendingWhenNotPublished is on, else it is empty or an error; use draft or pending there.',
  })
  latest!: ArticleRevision;

  @Field(() => [Tag])
  tags!: Tag[];

  @Field(() => [TrackingPixel], {
    description:
      'Counting pixels of the article, e.g. for ProLitteris. One with error could not be made: error says why.',
  })
  trackingPixels!: TrackingPixel[];

  @Field({
    nullable: true,
    description: 'Id of the original at the peer, for imported articles.',
  })
  peerArticleId?: string;

  peerId?: string;
  peer?: Peer;

  paywall?: Paywall;
  paywallId?: string;
}

@ObjectType()
export class PaginatedArticles extends PaginatedType(Article) {}

@ObjectType()
export class PaginatedArticleRevisions extends PaginatedType(ArticleRevision) {}

@InputType()
export class ArticleRevisionFilter {
  @Field({ nullable: true, description: 'Who created the revision.' })
  userId?: string;
}

@ArgsType()
export class ArticleRevisionListArgs {
  @Field()
  articleId!: string;

  @Field(() => ArticleRevisionFilter, { nullable: true })
  filter?: ArticleRevisionFilter;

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
export class CreateArticleInput extends OmitType(
  ArticleRevision,
  [
    'id',
    'createdAt',
    'publishedAt',
    'archivedAt',
    'userId',
    'user',
    'image',
    'socialMediaImage',
    'authors',
    'socialMediaAuthors',
    'blocks',
    'properties',
  ] as const,
  ArgsType
) {
  @Field({ description: 'Offered to peers for import.' })
  shared!: boolean;
  @Field({ nullable: true, description: 'null: free for everyone.' })
  paywallId?: string;
  @Field({
    description:
      'Left out of article lists and the sitemap; the URL still works.',
  })
  hidden!: boolean;
  @Field({
    description:
      'Hides the comment section on the website, existing comments included.',
  })
  disableComments!: boolean;
  @Field({
    nullable: true,
    description:
      'Last part of the URL, in lower case. Duplicates are not refused.',
  })
  slug?: string;
  @Field(() => Int, { nullable: true })
  likes?: number;

  @Field(() => [BlockContentInput])
  blocks!: BlockContentInput[];

  @Field(() => [String])
  tagIds!: string[];

  @Field(() => [ArticleRevisionAuthorInput])
  authors!: ArticleRevisionAuthorInput[];

  @Field(() => [String])
  socialMediaAuthorIds!: string[];

  @Field(() => [PropertyInput])
  properties!: PropertyInput[];
}

@InputType()
export class ArticleTemplateMetadataInput extends OmitType(
  CreateArticleInput,
  ['blocks', 'slug', 'likes'] as const,
  InputType
) {}

@ObjectType()
export class ArticleTemplateMetadata extends IntersectionType(
  PickType(
    ArticleRevision,
    [
      'preTitle',
      'title',
      'lead',
      'seoTitle',
      'seoDescription',
      'canonicalUrl',
      'breaking',
      'hideAuthor',
      'imageID',
      'image',
      'authors',
      'properties',
      'socialMediaTitle',
      'socialMediaDescription',
      'socialMediaAuthors',
      'socialMediaImageID',
      'socialMediaImage',
    ] as const,
    ObjectType
  ),
  PickType(
    Article,
    ['shared', 'hidden', 'disableComments', 'tags'] as const,
    ObjectType
  )
) {
  @Field({ nullable: true })
  paywallId?: string;
}

@ArgsType()
export class UpdateArticleInput extends CreateArticleInput {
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
export class PatchArticleInput extends PartialType(CreateArticleInput, {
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
export class ArticleFilter {
  @Field(() => [String], {
    nullable: true,
    description: 'An empty list finds nothing.',
  })
  ids?: string[];
  @Field({
    nullable: true,
    description:
      'Part of the title, case-insensitive. Also matches old revisions unless published, draft or pending is true.',
  })
  title?: string;
  @Field({
    nullable: true,
    description: 'Part of the pre-title. Searches the same revisions as title.',
  })
  preTitle?: string;
  @Field({
    nullable: true,
    description: 'Part of the lead. Searches the same revisions as title.',
  })
  lead?: string;
  @Field({
    nullable: true,
    description:
      'Full-text search in what was published: title, pre-title, lead and text. All words have to be there; or between words finds any of them, quotation marks find the exact words.',
  })
  body?: string;

  @Field({
    nullable: true,
    description: 'Whether it is offered to peers for import.',
  })
  shared?: boolean;
  @Field({
    nullable: true,
    description: 'Hidden articles are left out unless this is true.',
  })
  includeHidden?: boolean;
  @Field({
    nullable: true,
    description: 'true leaves out the articles with hideAuthor.',
  })
  excludeHideAuthor?: boolean;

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
    description: 'Author ids; matches articles by any of them.',
  })
  authors?: string[];
  @Field(() => [String], {
    nullable: true,
    description: 'Tag ids; matches articles with any of them.',
  })
  tags?: string[];
  @Field(() => [String], {
    nullable: true,
    description: 'Only include articles that have every one of these tags',
  })
  allTagsIn?: string[];
  @Field(() => [String], {
    nullable: true,
    description: 'Tag ids; leaves out articles with any of them.',
  })
  tagsNotIn?: string[];

  @Field({
    nullable: true,
    description: 'Only articles imported from this peer.',
  })
  peerId?: string;

  @Field(() => [String], { nullable: true })
  excludeIds?: string[];
}

/** The most URLs one sitemap file may hold. */
export const MAX_SITEMAP_ARTICLES = 50_000;

@ArgsType()
export class SitemapArticleListArgs {
  @Field({ nullable: true, description: 'Published at or after this date.' })
  publishedFrom?: Date;

  @Field({ nullable: true, description: 'Published before this date.' })
  publishedTo?: Date;

  @Field(() => SortOrder, {
    nullable: true,
    defaultValue: SortOrder.Descending,
  })
  order?: SortOrder;

  @Field(() => Int, { nullable: true, defaultValue: MAX_SITEMAP_ARTICLES })
  take?: number;
}

@ObjectType()
export class SitemapArticleRevision extends PickType(ArticleRevision, [
  'publishedAt',
  'title',
  'seoTitle',
  'socialMediaTitle',
] as const) {}

@ObjectType()
export class SitemapTag extends PickType(Tag, ['id', 'tag'] as const) {}

@ObjectType()
export class SitemapArticle extends PickType(Article, [
  'id',
  'slug',
  'url',
  'publishedAt',
] as const) {
  @Field({ nullable: true })
  peerId?: string;

  @Field(() => [SitemapTag])
  tags!: SitemapTag[];

  @Field(() => SitemapArticleRevision)
  latest!: SitemapArticleRevision;
}

@ArgsType()
export class ArticleListArgs {
  @Field(() => ArticleFilter, { nullable: true })
  filter?: ArticleFilter;

  @Field(() => ArticleSort, {
    nullable: true,
    defaultValue: ArticleSort.PublishedAt,
  })
  sort?: ArticleSort;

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
