import { createOptionalsArray, DataLoaderService } from '@wepublish/utils/api';
import { Document, PrismaClient } from '@prisma/client';
import { Injectable, Scope } from '@nestjs/common';

@Injectable({ scope: Scope.REQUEST })
export class DocumentDataloader extends DataLoaderService<Document> {
  constructor(protected prisma: PrismaClient) {
    super();
  }

  protected async loadByKeys(ids: string[]) {
    return createOptionalsArray(
      ids,
      await this.prisma.document.findMany({
        where: { id: { in: ids } },
      }),
      'id'
    );
  }
}
