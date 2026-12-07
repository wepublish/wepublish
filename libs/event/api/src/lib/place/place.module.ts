import { Module } from '@nestjs/common';
import { PublicContentInvalidatorModule } from '@wepublish/public-content-cache/api';
import { PrismaModule } from '@wepublish/nest-modules';
import { GintoModule } from '../ginto/ginto.module';
import { OrganizationModule } from '../organization/organization.module';
import { EventTaxonomyModule } from '../taxonomy/event-taxonomy.module';
import { PlaceDataloaderService } from './place-dataloader.service';
import { PlaceResolver } from './place.resolver';
import { PlaceService } from './place.service';

@Module({
  imports: [
    PrismaModule,
    PublicContentInvalidatorModule,
    OrganizationModule,
    EventTaxonomyModule,
    GintoModule,
  ],
  providers: [PlaceService, PlaceResolver, PlaceDataloaderService],
  exports: [PlaceService, PlaceDataloaderService],
})
export class PlaceModule {}
