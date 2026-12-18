import { Parent, ResolveField, Resolver } from '@nestjs/graphql';
import { WebsiteRemoteFont } from '@wepublish/settings/api';
import { Document } from './document.model';
import { DocumentDataloader } from './document.dataloader';

@Resolver(() => WebsiteRemoteFont)
export class WebsiteFontDocumentResolver {
  constructor(private documents: DocumentDataloader) {}

  @ResolveField(() => Document, { nullable: true })
  public async document(@Parent() font: WebsiteRemoteFont) {
    if (!font.documentId) {
      return null;
    }

    return this.documents.load(font.documentId);
  }
}
