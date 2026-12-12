import { Parent, ResolveField, Resolver } from '@nestjs/graphql';
import { PrismaClient } from '@prisma/client';
import { WebsiteRemoteFont } from '@wepublish/settings/api';
import { Document } from './document.model';

@Resolver(() => WebsiteRemoteFont)
export class WebsiteFontDocumentResolver {
  constructor(private prisma: PrismaClient) {}

  @ResolveField(() => Document, { nullable: true })
  public async document(@Parent() font: WebsiteRemoteFont) {
    if (!font.documentId) {
      return null;
    }

    return this.prisma.document.findUnique({ where: { id: font.documentId } });
  }
}
