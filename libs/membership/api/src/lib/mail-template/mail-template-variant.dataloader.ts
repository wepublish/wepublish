import { Injectable, Scope } from '@nestjs/common';
import { MailChannel, MailTemplateVariant, PrismaClient } from '@prisma/client';
import { VERSION_ATTACHMENT_IDS } from '@wepublish/mail/api';
import { DataLoaderService } from '@wepublish/utils/api';
import { groupBy } from 'ramda';

/** The email first: it is the version every template had before letters. */
const CHANNEL_ORDER = Object.values(MailChannel);

const byChannel = <T extends { channel: MailChannel }>(variants: T[] = []) =>
  [...variants].sort(
    (a, b) =>
      CHANNEL_ORDER.indexOf(a.channel) - CHANNEL_ORDER.indexOf(b.channel)
  );

export type MailTemplateVariantSummary = Pick<
  MailTemplateVariant,
  'templateId' | 'channel' | 'subject'
>;

/**
 * Which channels each template is written for, and under which subject. Lists
 * and pickers ask this once per row, so it is batched and leaves the bodies —
 * whole emails — in the database.
 */
@Injectable({
  scope: Scope.REQUEST,
})
export class MailTemplateVariantSummaryDataloader extends DataLoaderService<
  MailTemplateVariantSummary[]
> {
  constructor(private prisma: PrismaClient) {
    super();
  }

  protected async loadByKeys(templateIds: string[]) {
    const variants = groupBy(
      variant => variant.templateId,
      await this.prisma.mailTemplateVariant.findMany({
        where: { templateId: { in: templateIds } },
        select: { templateId: true, channel: true, subject: true },
      })
    );

    return templateIds.map(id => byChannel(variants[id]));
  }
}

export type MailTemplateVariantWithAttachments = MailTemplateVariant & {
  attachments: { documentId: string }[];
};

/**
 * Every version of a template in full, with its own documents, for the view
 * that edits them.
 */
@Injectable({
  scope: Scope.REQUEST,
})
export class MailTemplateVariantDataloader extends DataLoaderService<
  MailTemplateVariantWithAttachments[]
> {
  constructor(private prisma: PrismaClient) {
    super();
  }

  protected async loadByKeys(templateIds: string[]) {
    const variants = groupBy(
      variant => variant.templateId,
      await this.prisma.mailTemplateVariant.findMany({
        where: { templateId: { in: templateIds } },
        include: VERSION_ATTACHMENT_IDS,
      })
    );

    return templateIds.map(id => byChannel(variants[id]));
  }
}

export type MailTemplateLetterDetail = {
  templateId: string;
  letterLayout: { name: string } | null;
};

/**
 * What the letter version of each template is printed on: the name of its
 * stationery. Only the template table asks for it.
 */
@Injectable({
  scope: Scope.REQUEST,
})
export class MailTemplateLetterDetailDataloader extends DataLoaderService<MailTemplateLetterDetail> {
  constructor(private prisma: PrismaClient) {
    super();
  }

  protected async loadByKeys(templateIds: string[]) {
    const letters = await this.prisma.mailTemplateVariant.findMany({
      where: { templateId: { in: templateIds }, channel: MailChannel.letter },
      select: {
        templateId: true,
        letterLayout: { select: { name: true } },
      },
    });

    return templateIds.map(
      id => letters.find(letter => letter.templateId === id) ?? null
    );
  }
}
