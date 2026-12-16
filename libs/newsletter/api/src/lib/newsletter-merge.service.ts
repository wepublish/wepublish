import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import {
  evaluateMergeField,
  loadMergeContext,
  NEWSLETTER_MERGE_OPTIONS,
} from '@wepublish/membership/api';
import {
  compileMerge,
  MergeSyntaxError,
  mergeFieldValues,
  renderMerge,
  validateMerge,
} from '@wepublish/newsletter/email';

/**
 * The merge-field definitions (D8) applied to an issue: what a send over SMTP
 * could not fill, and the issue as one reader would get it.
 */
@Injectable()
export class NewsletterMergeService {
  constructor(private prisma: PrismaClient) {}

  private definitions() {
    return this.prisma.newsletterMergeField.findMany({
      orderBy: { position: 'asc' },
      select: { tag: true, expression: true, fallback: true },
    });
  }

  /**
   * What a send over SMTP would refuse (§6.2). For a Mailchimp campaign the
   * report shows them as what to change before the medium moves.
   *
   * The sender's phone and the list's description are taken as present: the
   * campaign has neither a sender nor a list until it is sent over SMTP.
   */
  async smtpProblems(html: string): Promise<string[]> {
    let template;

    try {
      template = compileMerge(html, 'html');
    } catch (error) {
      if (error instanceof MergeSyntaxError) {
        return [error.message];
      }

      throw error;
    }

    const [definitions, lists] = await Promise.all([
      this.definitions(),
      this.prisma.newsletterList.findMany({ select: { id: true } }),
    ]);

    return validateMerge({
      html: template,
      fields: definitions.map(({ tag }) => tag),
      lists,
      sender: { phone: true },
      list: { description: true },
    });
  }

  /**
   * The issue with one reader's values in its merge fields, and their fallback
   * where a value is empty. System tags and groups are left for Mailchimp to
   * fill, as in the mail it sends.
   */
  async preview(html: string, userId: string): Promise<string> {
    const [context, definitions] = await Promise.all([
      loadMergeContext(this.prisma, userId),
      this.definitions(),
    ]);

    if (!context) {
      throw new NotFoundException('Person nicht gefunden');
    }

    let template;

    try {
      template = compileMerge(html, 'html');
    } catch (error) {
      if (error instanceof MergeSyntaxError) {
        throw new BadRequestException(error.message);
      }

      throw error;
    }

    const values = Object.fromEntries(
      definitions.map(({ tag, expression }) => [
        tag,
        evaluateMergeField(expression, context, NEWSLETTER_MERGE_OPTIONS),
      ])
    );

    return renderMerge(template, {
      fields: mergeFieldValues(definitions, values),
      system: {},
    });
  }
}
