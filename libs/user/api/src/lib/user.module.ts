import { Module } from '@nestjs/common';
import { HttpModule } from '@nestjs/axios';
import { ImageModule } from '@wepublish/image/api';
import { MailchimpContactModule } from '@wepublish/mail/api';
import { AuthenticationModule } from '@wepublish/authentication/api';
import { PrismaModule } from '@wepublish/nest-modules';
import { SessionCacheModule } from '@wepublish/authentication/api';
import { PublicContentInvalidatorModule } from '@wepublish/public-content-cache/api';
import { UserDataloaderService } from './user-dataloader.service';
import {
  HasOptionalUserLcResolver,
  HasOptionalUserResolver,
  HasUserLcResolver,
  HasUserResolver,
} from './has-user/has-user.resolver';
import { UserService } from './user.service';
import { ProfileService } from './profile.service';
import { ProfileResolver } from './profile.resolver';
import { UserRoleResolver } from './user-role.resolver';
import { UserRoleService } from './user-role.service';
import { UserRoleDataloader } from './user-role.dataloader';
import { SensitiveDataUserResolver } from './sensitive-data-user.resolver';
import { BaseUserResolver } from './base-user.resolver';
import {
  HasSensitiveDataUserResolver,
  HasSensitiveDataUserLcResolver,
  HasOptionalSensitiveDataUserResolver,
  HasOptionalSensitiveDataUserLcResolver,
} from './has-sensitive-data-user/has-sensitive-data-user.resolver';
import { UserResolver } from './user.resolver';
import {
  WebhookEndpointCreatorResolver,
  WebhookNotifiableUsersResolver,
} from './webhook-endpoint-creator.resolver';
import { HibpService } from './hibp.service';
import { UserSubscriptionCountDataloader } from './user-subscription-count.dataloader';
import { UserSubscriptionOverviewDataloader } from './user-subscription-overview.dataloader';
import { UserEmailQualityDataloader } from './user-email-quality.dataloader';

@Module({
  imports: [
    PublicContentInvalidatorModule,
    PrismaModule,
    ImageModule,
    HttpModule,
    MailchimpContactModule,
    AuthenticationModule,
    SessionCacheModule,
  ],
  providers: [
    HibpService,
    UserDataloaderService,
    HasUserResolver,
    HasUserLcResolver,
    HasOptionalUserResolver,
    HasOptionalUserLcResolver,
    HasSensitiveDataUserResolver,
    HasSensitiveDataUserLcResolver,
    HasOptionalSensitiveDataUserResolver,
    HasOptionalSensitiveDataUserLcResolver,
    UserSubscriptionCountDataloader,
    UserSubscriptionOverviewDataloader,
    UserEmailQualityDataloader,
    UserService,
    SensitiveDataUserResolver,
    BaseUserResolver,
    ProfileResolver,
    ProfileService,
    UserRoleResolver,
    UserRoleService,
    UserRoleDataloader,
    UserResolver,
    WebhookEndpointCreatorResolver,
    WebhookNotifiableUsersResolver,
  ],
  exports: [UserDataloaderService, UserRoleDataloader, UserService],
})
export class UserModule {}
