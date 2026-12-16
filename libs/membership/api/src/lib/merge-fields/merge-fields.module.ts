import { Module } from '@nestjs/common';
import { PrismaModule } from '@wepublish/nest-modules';
import { NewsletterMergeFieldResolver } from './newsletter-merge-field.resolver';
import { NewsletterMergeFieldService } from './newsletter-merge-field.service';

@Module({
  imports: [PrismaModule],
  providers: [NewsletterMergeFieldService, NewsletterMergeFieldResolver],
  exports: [NewsletterMergeFieldService],
})
export class MergeFieldsModule {}
