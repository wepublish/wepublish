import { PublicContentInvalidatorModule } from '@wepublish/public-content-cache/api';
import { ArticlePublicationWatcher } from './article-publication.watcher';
import { ArticleWebhookEvents } from './article-webhook-events';
import { forwardRef, Module } from '@nestjs/common';
import { ImageModule } from '@wepublish/image/api';
import { PrismaModule } from '@wepublish/nest-modules';
import { ArticleDataloaderService } from './article-dataloader.service';
import { ArticleResolver } from './article.resolver';
import { ArticleService } from './article.service';
import { ArticleRevisionDataloaderService } from './article-revision-dataloader.service';
import { ArticleRevisionResolver } from './article-revision.resolver';
import { AuthorModule } from '@wepublish/author/api';
import {
  HasArticleLcResolver,
  HasArticleResolver,
  HasOptionalArticleLcResolver,
  HasOptionalArticleResolver,
} from './has-article/has-article.resolver';
import {
  BlockContentModule,
  BlockTemplateModule,
} from '@wepublish/block-content/api';
import { SettingModule } from '@wepublish/settings/api';
import { TagModule } from '@wepublish/tag/api';
import {
  ArticleTemplateMetadataResolver,
  ArticleTemplateResolver,
} from './article-template/article-template.resolver';
import { ArticleTemplateService } from './article-template/article-template.service';

@Module({
  imports: [
    PublicContentInvalidatorModule,
    PrismaModule,
    ImageModule,
    AuthorModule,
    SettingModule,
    TagModule,
    forwardRef(() => BlockContentModule),
    forwardRef(() => BlockTemplateModule),
  ],
  providers: [
    ArticlePublicationWatcher,
    ArticleWebhookEvents,
    ArticleDataloaderService,
    ArticleRevisionDataloaderService,
    ArticleService,
    ArticleResolver,
    ArticleRevisionResolver,
    ArticleTemplateService,
    ArticleTemplateResolver,
    ArticleTemplateMetadataResolver,

    HasArticleResolver,
    HasArticleLcResolver,
    HasOptionalArticleResolver,
    HasOptionalArticleLcResolver,
  ],
  exports: [
    ArticleDataloaderService,
    ArticleRevisionDataloaderService,
    ArticleService,
  ],
})
export class ArticleModule {}
