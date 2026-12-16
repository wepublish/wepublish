import {
  ArgsType,
  Field,
  InputType,
  Int,
  IntersectionType,
  ObjectType,
  OmitType,
  PickType,
  registerEnumType,
} from '@nestjs/graphql';
import { Image } from '@wepublish/image/api';
import { Author } from '@wepublish/author/api';
import { Tag } from '@wepublish/tag/api';
import { DateFilter, PaginatedType, SortOrder } from '@wepublish/utils/api';
import {
  BlockContent,
  BlockContentInput,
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
});

@ObjectType()
export class ArticleRevisionAuthor {
  @Field(() => Author)
  author!: Author;

  @Field({ nullable: true })
  role?: string;
}

@InputType()
export class ArticleRevisionAuthorInput {
  @Field()
  authorId!: string;

  @Field({ nullable: true })
  role?: string;
}

@ObjectType({
  implements: () => [HasBlockContent, HasOptionalUserLc],
})
export class ArticleRevision implements HasBlockContent, HasOptionalUserLc {
  blocks!: Array<typeof BlockContent>;
  articleId!: string;

  // The user who created this revision. `userId` is populated from the DB row;
  // `user` is resolved by the global HasOptionalUserLc resolver.
  userId?: string;
  user?: User;

  @Field()
  id!: string;
  @Field()
  createdAt!: Date;

  @Field({ nullable: true })
  publishedAt?: Date;

  @Field({ nullable: true })
  archivedAt?: Date;

  @Field({ nullable: true })
  preTitle?: string;
  @Field({ nullable: true })
  title?: string;
  @Field({ nullable: true })
  lead?: string;

  @Field({ nullable: true })
  imageID?: string;
  @Field(() => Image, { nullable: true })
  image?: Image;

  @Field(() => [ArticleRevisionAuthor])
  authors!: ArticleRevisionAuthor[];

  @Field({ nullable: true })
  canonicalUrl?: string;

  @Field()
  hideAuthor!: boolean;

  @Field()
  breaking!: boolean;
  @Field(() => [Property])
  properties!: Property[];

  @Field({ nullable: true })
  seoTitle?: string;
  @Field({ nullable: true })
  seoDescription?: string;
  @Field({ nullable: true })
  socialMediaTitle?: string;
  @Field({ nullable: true })
  socialMediaDescription?: string;
  @Field(() => [Author])
  socialMediaAuthors!: Author[];
  @Field({ nullable: true })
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

  @Field()
  modifiedAt!: Date;

  @Field({ nullable: true })
  slug?: string;

  @Field(() => Int)
  likes!: number;

  @Field()
  url!: string;

  @Field()
  previewUrl!: string;

  @Field({ nullable: true })
  publishedAt?: Date;

  @Field()
  shared!: boolean;

  @Field()
  hidden!: boolean;

  @Field()
  disableComments!: boolean;

  @Field()
  contentGateDisabled!: boolean;

  @Field(() => ArticleRevision, { nullable: true })
  draft?: ArticleRevision;

  @Field(() => ArticleRevision, { nullable: true })
  pending?: ArticleRevision;

  @Field(() => ArticleRevision, { nullable: true })
  published?: ArticleRevision;

  @Field(() => ArticleRevision)
  latest!: ArticleRevision;

  @Field(() => [Tag])
  tags!: Tag[];

  @Field(() => [TrackingPixel])
  trackingPixels!: TrackingPixel[];

  @Field({ nullable: true })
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
  @Field({ nullable: true })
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

  @Field(() => Int, { nullable: true, defaultValue: 10 })
  take?: number;

  @Field(() => Int, { nullable: true, defaultValue: 0 })
  skip?: number;

  @Field({ nullable: true })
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
    'articleId',
  ] as const,
  ArgsType
) {
  @Field()
  shared!: boolean;
  @Field({ nullable: true })
  paywallId?: string;
  @Field()
  hidden!: boolean;
  @Field()
  disableComments!: boolean;
  @Field({ nullable: true })
  contentGateDisabled?: boolean;
  @Field({ nullable: true })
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
}

@InputType()
export class ArticleFilter {
  @Field(() => [String], { nullable: true })
  ids?: string[];
  @Field({ nullable: true })
  title?: string;
  @Field({ nullable: true })
  preTitle?: string;
  @Field({ nullable: true })
  lead?: string;
  @Field({ nullable: true })
  body?: string;

  @Field({ nullable: true })
  shared?: boolean;
  @Field({ nullable: true })
  includeHidden?: boolean;
  @Field({ nullable: true })
  excludeHideAuthor?: boolean;

  @Field({ nullable: true })
  publicationDateFrom?: DateFilter;
  @Field({ nullable: true })
  publicationDateTo?: DateFilter;

  @Field({ nullable: true })
  draft?: boolean;
  @Field({ nullable: true })
  published?: boolean;
  @Field({ nullable: true })
  pending?: boolean;

  @Field(() => [String], { nullable: true })
  authors?: string[];
  @Field(() => [String], { nullable: true })
  tags?: string[];
  @Field(() => [String], {
    nullable: true,
    description: 'Only include articles that have every one of these tags',
  })
  allTagsIn?: string[];
  @Field(() => [String], { nullable: true })
  tagsNotIn?: string[];

  @Field({ nullable: true })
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

  @Field(() => Int, { nullable: true, defaultValue: 10 })
  take?: number;

  @Field(() => Int, { nullable: true, defaultValue: 0 })
  skip?: number;

  @Field({ nullable: true })
  cursorId?: string;
}
