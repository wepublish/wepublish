import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, PrismaClient } from '@prisma/client';
import {
  mergeTagName,
  SMTP_SYSTEM_TAGS,
  SYSTEM_MERGE_TAGS,
} from '@wepublish/newsletter/email';
import { mergeExpressionError } from './merge-field-evaluator';

export interface NewsletterMergeFieldData {
  tag: string;
  label: string;
  description?: string | null;
  expression: string;
  fallback?: string;
}

/**
 * Mailchimp's own limit for a merge field's tag, which the sync writes into
 * the audience: a letter, then letters, digits and `_`, ten characters at most.
 */
const TAG = /^[A-Z][A-Z0-9_]{0,9}$/;

const SYSTEM_TAGS = new Set([
  ...SYSTEM_MERGE_TAGS.map(({ tag }) => mergeTagName(tag)),
  ...Object.keys(SMTP_SYSTEM_TAGS),
]);

const isPrismaError = (error: unknown, code: string) =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === code;

/**
 * The merge-field definitions (D8): one set per medium, read by the newsletter
 * and by the Mailchimp sync, which writes each tag's value into its audience.
 */
@Injectable()
export class NewsletterMergeFieldService {
  constructor(private prisma: PrismaClient) {}

  list() {
    return this.prisma.newsletterMergeField.findMany({
      orderBy: { position: 'asc' },
    });
  }

  async create(input: NewsletterMergeFieldData) {
    const data = this.checked(input);
    const { _max } = await this.prisma.newsletterMergeField.aggregate({
      _max: { position: true },
    });

    return this.write(data.tag, () =>
      this.prisma.newsletterMergeField.create({
        data: {
          tag: data.tag,
          label: data.label,
          description: data.description ?? null,
          expression: data.expression,
          fallback: data.fallback ?? '',
          position: (_max.position ?? -1) + 1,
        },
      })
    );
  }

  async update(id: string, input: Partial<NewsletterMergeFieldData>) {
    const data = this.checked(input);

    return this.write(data.tag, () =>
      this.prisma.newsletterMergeField.update({ where: { id }, data })
    );
  }

  async delete(id: string) {
    return this.write(undefined, () =>
      this.prisma.newsletterMergeField.delete({ where: { id } })
    );
  }

  private checked<T extends Partial<NewsletterMergeFieldData>>(input: T): T {
    const data = { ...input };

    if (data.tag !== undefined) {
      data.tag = data.tag.trim().toUpperCase();

      if (SYSTEM_TAGS.has(data.tag)) {
        throw new BadRequestException(`«${data.tag}» ist ein System-Tag`);
      }

      if (!TAG.test(data.tag)) {
        throw new BadRequestException(
          'Der Tag muss mit einem Buchstaben beginnen und darf nur Buchstaben, Ziffern und _ enthalten, höchstens 10 Zeichen'
        );
      }
    }

    if (data.label !== undefined) {
      data.label = data.label.trim();

      if (!data.label) {
        throw new BadRequestException('Die Bezeichnung fehlt');
      }
    }

    if (data.expression !== undefined) {
      data.expression = data.expression.trim();
      const error = mergeExpressionError(data.expression);

      if (error) {
        throw new BadRequestException(error);
      }
    }

    return data;
  }

  private async write<T>(tag: string | undefined, run: () => Promise<T>) {
    try {
      return await run();
    } catch (error) {
      if (isPrismaError(error, 'P2002')) {
        throw new BadRequestException(`Den Tag «${tag}» gibt es schon`);
      }

      if (isPrismaError(error, 'P2025')) {
        throw new NotFoundException('Merge-Feld nicht gefunden');
      }

      throw error;
    }
  }
}
