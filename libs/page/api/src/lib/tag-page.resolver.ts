import { Parent, ResolveField, Resolver } from '@nestjs/graphql';
import { PrismaClient, Tag as PTag, TagType } from '@prisma/client';
import { PreviewMode } from '@wepublish/permissions/api';
import { Tag } from '@wepublish/tag/api';

/**
 * Rule: a published page carrying the page tag `p-<name>` replaces the
 * website's `/a/tag/<name>`. Only the website's `Tag` query selects this, so
 * the lookup runs once per tag page, never per teaser.
 */
@Resolver(() => Tag)
export class TagPageResolver {
  constructor(private prisma: PrismaClient) {}

  @ResolveField(() => String, {
    nullable: true,
    description:
      'The published page tagged `p-<tag>`, shown at the url of the tag instead of its list of articles.',
  })
  async pageId(@Parent() tag: PTag, @PreviewMode() isPreview: boolean) {
    if (tag.type !== TagType.Article || !tag.tag) {
      return null;
    }

    const page = await this.prisma.page.findFirst({
      select: { id: true },
      where: {
        tags: {
          some: {
            tag: {
              type: TagType.Page,
              tag: { equals: `p-${tag.tag}`, mode: 'insensitive' },
            },
          },
        },
        ...(!isPreview && { PagesRevisionPublished: { isNot: null } }),
      },
      // Several pages carry the tag: the newest one wins.
      orderBy: { publishedAt: 'desc' },
    });

    return page?.id ?? null;
  }
}
