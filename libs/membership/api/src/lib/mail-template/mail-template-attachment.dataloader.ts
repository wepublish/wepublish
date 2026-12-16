import { Injectable, Scope } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { VersionAttachments } from '@wepublish/mail/api';
import { DataLoaderService } from '@wepublish/utils/api';
import { groupBy } from 'ramda';

export type MailTemplateVersionDocuments = VersionAttachments & {
  attachments: {
    documentId: string;
    document: { title: string | null; filename: string | null };
  }[];
};

/**
 * The documents each version of a template lists, with their names and what
 * decides whether a letter takes the email's. Lists and pickers ask this once
 * per row, so it is one query for all of them.
 */
@Injectable({
  scope: Scope.REQUEST,
})
export class MailTemplateAttachmentDataloader extends DataLoaderService<
  MailTemplateVersionDocuments[]
> {
  constructor(private prisma: PrismaClient) {
    super();
  }

  protected async loadByKeys(templateIds: string[]) {
    const versions = groupBy(
      version => version.templateId,
      await this.prisma.mailTemplateVariant.findMany({
        where: { templateId: { in: templateIds } },
        select: {
          templateId: true,
          channel: true,
          sameAsMail: true,
          ownAttachments: true,
          attachments: {
            orderBy: { position: 'asc' },
            select: {
              documentId: true,
              document: { select: { title: true, filename: true } },
            },
          },
        },
      })
    );

    return templateIds.map(id => versions[id] ?? []);
  }
}
