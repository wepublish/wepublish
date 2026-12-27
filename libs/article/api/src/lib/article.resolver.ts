import {
  Args,
  Mutation,
  Parent,
  Query,
  ResolveField,
  Resolver,
} from '@nestjs/graphql';
import { ArticleDataloaderService } from './article-dataloader.service';
import {
  Article,
  ArticleListArgs,
  ArticleRevision,
  ArticleRevisionListArgs,
  CreateArticleInput,
  PaginatedArticleRevisions,
  PaginatedArticles,
  PatchArticleInput,
  SitemapArticle,
  SitemapArticleListArgs,
  UpdateArticleInput,
} from './article.model';
import { ArticleTagDataloader, Tag } from '@wepublish/tag/api';
import { ArticleService } from './article.service';
import { ArticleRevisionDataloaderService } from './article-revision-dataloader.service';
import { URLAdapter } from '@wepublish/nest-modules';
import { Article as PArticle } from '@prisma/client';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import {
  CanCreateArticle,
  CanDeleteArticle,
  CanGetArticle,
  CanPublishArticle,
} from '@wepublish/permissions';
import { Permissions, PreviewMode } from '@wepublish/permissions/api';
import {
  CurrentUser,
  Public,
  actorUserIdOf,
  AuthSession,
} from '@wepublish/authentication/api';
import {
  TrackingPixelDataloader,
  TrackingPixelService,
} from '@wepublish/tracking-pixel/api';
import { SettingDataloaderService, SettingName } from '@wepublish/settings/api';

@Resolver(() => Article)
export class ArticleResolver {
  constructor(
    private articleDataloader: ArticleDataloaderService,
    private articleRevisionsDataloader: ArticleRevisionDataloaderService,
    private articleService: ArticleService,
    private trackingPixelService: TrackingPixelService,
    private urlAdapter: URLAdapter,
    private settings: SettingDataloaderService,
    private trackingPixelDataloader: TrackingPixelDataloader,
    private tagDataLoader: ArticleTagDataloader
  ) {}

  @Public()
  @Query(() => Article, { description: `Returns an article by id or slug.` })
  public async article(
    @Args('id', { nullable: true }) id?: string,
    @Args('slug', { nullable: true }) slug?: string
  ) {
    if (id != null) {
      const article = await this.articleDataloader.load(id);

      if (!article) {
        throw new NotFoundException(`Article with id ${id} was not found.`);
      }

      if (!article?.peerId) {
        await this.trackingPixelService.addMissingArticleTrackingPixels(id);
      }

      return article;
    }

    if (slug != null) {
      const article = await this.articleService.getArticleBySlug(slug);

      if (!article) {
        throw new NotFoundException(`Article with slug ${slug} was not found.`);
      }

      if (!article?.peerId) {
        await this.trackingPixelService.addMissingArticleTrackingPixels(
          article.id
        );
      }

      return article;
    }

    throw new BadRequestException('Article id or slug required.');
  }

  @Permissions(CanGetArticle)
  @Query(() => PaginatedArticleRevisions, {
    description: `Returns a paginated list of revisions (version history) for an article.`,
  })
  public articleRevisions(@Args() args: ArticleRevisionListArgs) {
    return this.articleService.getArticleRevisions(args);
  }

  @Permissions(CanGetArticle)
  @Query(() => ArticleRevision, {
    nullable: true,
    description: `Returns a single article revision including its full content.`,
  })
  public articleRevision(@Args('id') id: string) {
    return this.articleService.getRevisionById(id);
  }

  @Public()
  @Query(() => PaginatedArticles, {
    description: `Returns a paginated list of articles based on the filters given.`,
  })
  public articles(
    @Args() args: ArticleListArgs,
    @PreviewMode() isPreview: boolean
  ) {
    if (!isPreview) {
      args.filter = {
        ...args.filter,
        draft: undefined,
        pending: undefined,
        published: true,
      };
    }

    return this.articleService.getArticles(args);
  }

  @Public()
  @Query(() => [SitemapArticle], {
    description: `Returns the published articles of a time range with only what a sitemap entry needs.`,
  })
  public async sitemapArticles(@Args() args: SitemapArticleListArgs) {
    const articles = await this.articleService.getSitemapArticles(args);

    return Promise.all(
      articles.map(async article => ({
        ...article,
        url: await this.urlAdapter.getArticleUrl(article),
      }))
    );
  }

  @Permissions(CanCreateArticle)
  @Mutation(() => Article, {
    description: `Creates an article.`,
  })
  public createArticle(
    @Args() input: CreateArticleInput,
    @CurrentUser() session: AuthSession | undefined
  ) {
    return this.articleService.createArticle(input, actorUserIdOf(session));
  }

  @Permissions(CanCreateArticle)
  @Mutation(() => Article, {
    description: `Replaces the whole content with a new draft: a title, lead, image or other text that is left out is emptied. slug, tagIds, hidden, shared, paywallId, disableComments and likes are not part of the draft: they change the live article at once. To change single values use patchArticle.`,
  })
  public updateArticle(
    @Args() input: UpdateArticleInput,
    @CurrentUser() session: AuthSession | undefined
  ) {
    return this.articleService.updateArticle(input, actorUserIdOf(session));
  }

  @Permissions(CanCreateArticle)
  @Mutation(() => Article, {
    description: `Saves a new draft that changes only the arguments given; everything left out stays as in the newest revision. A list that is given replaces the whole list. Does not publish. slug, tagIds, hidden, shared, paywallId, disableComments and likes are not part of the draft: they change the live article at once.`,
  })
  public patchArticle(
    @Args() input: PatchArticleInput,
    @CurrentUser() session: AuthSession | undefined
  ) {
    return this.articleService.patchArticle(input, actorUserIdOf(session));
  }

  @Permissions(CanCreateArticle)
  @Mutation(() => Article, {
    description: `Duplicates an article.`,
  })
  public duplicateArticle(
    @Args('id') id: string,
    @CurrentUser() session: AuthSession | undefined
  ) {
    return this.articleService.duplicateArticle(id, actorUserIdOf(session));
  }

  @Permissions(CanDeleteArticle)
  @Mutation(() => String, {
    description: `Deletes an article.`,
  })
  public async deleteArticle(@Args('id') id: string) {
    return (await this.articleService.deleteArticle(id)).id;
  }

  @Permissions(CanPublishArticle)
  @Mutation(() => Article, {
    description: `Publishes an article at the given time.`,
  })
  public publishArticle(
    @Args('id') id: string,
    @Args('publishedAt', { description: 'A time in the future schedules it.' })
    publishedAt: Date
  ) {
    return this.articleService.publishArticle(id, publishedAt);
  }

  @Permissions(CanPublishArticle)
  @Mutation(() => Article, {
    description: `Unpublishes all revisions of an article.`,
  })
  public unpublishArticle(@Args('id') id: string) {
    return this.articleService.unpublishArticle(id);
  }

  @Permissions(CanCreateArticle)
  @Mutation(() => Article, {
    description: `Discards the current draft and reverts to the latest published revision.`,
  })
  public discardArticleDraft(@Args('id') id: string) {
    return this.articleService.discardArticleDraft(id);
  }

  @Permissions(CanCreateArticle)
  @Mutation(() => Article, {
    description: `Restores an older revision of an article as a new draft.`,
  })
  public restoreArticleRevision(
    @Args('id') id: string,
    @Args('revisionId') revisionId: string,
    @CurrentUser() session: AuthSession | undefined
  ) {
    return this.articleService.restoreArticleRevision(
      id,
      revisionId,
      actorUserIdOf(session)
    );
  }

  @Public()
  @Mutation(() => Article, {
    description: `Likes an article.`,
  })
  public likeArticle(@Args('id') id: string) {
    return this.articleService.likeArticle(id);
  }

  @Public()
  @Mutation(() => Article, {
    description: `Dislikes an article.`,
  })
  public dislikeArticle(@Args('id') id: string) {
    return this.articleService.dislikeArticle(id);
  }

  @ResolveField(() => ArticleRevision)
  async latest(@Parent() parent: PArticle, @PreviewMode() isPreview: boolean) {
    const { id: articleId } = parent;
    const { draft, pending, published } =
      await this.articleRevisionsDataloader.load(articleId);

    if (!isPreview) {
      if (published) {
        return published;
      }

      const showPending = !!(
        await this.settings.load(SettingName.SHOW_PENDING_WHEN_NOT_PUBLISHED)
      )?.value;

      return showPending && pending;
    }

    return draft ?? pending ?? published;
  }

  @Permissions(CanGetArticle)
  @ResolveField(() => ArticleRevision, { nullable: true })
  async draft(@Parent() parent: PArticle) {
    const { id: articleId } = parent;
    const { draft } = await this.articleRevisionsDataloader.load(articleId);

    return draft;
  }

  @Permissions(CanGetArticle)
  @ResolveField(() => ArticleRevision, { nullable: true })
  async pending(@Parent() parent: PArticle) {
    const { id: articleId } = parent;
    const { pending } = await this.articleRevisionsDataloader.load(articleId);

    return pending;
  }

  @ResolveField(() => ArticleRevision, { nullable: true })
  async published(@Parent() parent: PArticle) {
    const { id: articleId } = parent;
    const { published } = await this.articleRevisionsDataloader.load(articleId);

    return published;
  }

  @ResolveField(() => String, { nullable: true })
  async url(@Parent() parent: PArticle) {
    return this.urlAdapter.getArticleUrl(parent);
  }

  @ResolveField(() => String, { nullable: true })
  async previewUrl(@Parent() parent: PArticle) {
    return this.urlAdapter.getArticlePreviewUrl(parent);
  }

  @ResolveField(() => [Tag])
  async tags(@Parent() parent: PArticle) {
    return this.tagDataLoader.load(parent.id);
  }

  @ResolveField(() => String, { nullable: true })
  async trackingPixels(@Parent() { id }: PArticle) {
    return this.trackingPixelDataloader.load(id);
  }
}
