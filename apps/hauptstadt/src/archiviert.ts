import { ArticleFilter } from '@wepublish/website/api';

export const TAG_NACHTLEBEN = 'nachtleben';
export const TAG_ARCHIVIERT = 'archiviert';

type MaybeTag = { tag?: string | null };

export const hasTag = (tags: MaybeTag[] | null | undefined, name: string) =>
  !!tags?.some(({ tag }) => tag?.toLowerCase() === name);

export const isArchived = (tags?: MaybeTag[] | null) =>
  hasTag(tags, TAG_ARCHIVIERT);

export const isNachtleben = (tags?: MaybeTag[] | null) =>
  hasTag(tags, TAG_NACHTLEBEN);

export type ArticlePageVariant = 'default' | 'archive';

export type ArticleRedirect = { href: string; statusCode: 307 | 308 };

export const articleRedirect = (
  variant: ArticlePageVariant,
  article: { slug?: string | null; tags: MaybeTag[] } | null | undefined
): ArticleRedirect | null => {
  if (!article) {
    return null;
  }

  if (variant === 'default') {
    // Nachtleben articles hand their ranking to the ausgang-in-bern page; archived ones stay readable under /archive.
    if (isNachtleben(article.tags)) {
      return { href: '/ausgang-in-bern', statusCode: 308 };
    }

    if (isArchived(article.tags) && article.slug) {
      return { href: `/archive/${article.slug}`, statusCode: 307 };
    }

    return null;
  }

  return isArchived(article.tags) ? null : (
      { href: `/a/${article.slug}`, statusCode: 307 }
    );
};

type TagPageRule = {
  hidden?: boolean;
  excludeTags?: string[];
  requireTags?: string[];
};

const tagPageRules: Record<string, TagPageRule> = {
  kultur: { excludeTags: [TAG_ARCHIVIERT] },
  nachtleben: { requireTags: [TAG_ARCHIVIERT] },
  [TAG_ARCHIVIERT]: { hidden: true },
};

// Matched on the canonical tag name, so URL case variants like /a/tag/Kultur cannot bypass it.
export const tagPageRule = (tag: string | null | undefined): TagPageRule =>
  tagPageRules[tag?.toLowerCase() ?? ''] ?? {};

export const tagPageRuleTags = ({ excludeTags, requireTags }: TagPageRule) => [
  ...(excludeTags ?? []),
  ...(requireTags ?? []),
];

export type TagArticleFilter = Pick<
  ArticleFilter,
  'tags' | 'allTagsIn' | 'tagsNotIn'
>;

export const tagArticleFilter = (
  pageTagId: string,
  { excludeTags, requireTags }: TagPageRule,
  ruleTagIds: Record<string, string>
): TagArticleFilter => {
  const resolveIds = (names?: string[]) =>
    (names ?? []).map(name => ruleTagIds[name]).filter(Boolean);

  const requireIds = resolveIds(requireTags);
  const excludeIds = resolveIds(excludeTags);

  return {
    ...(requireIds.length ?
      { allTagsIn: [pageTagId, ...requireIds] }
    : { tags: [pageTagId] }),
    ...(excludeIds.length ? { tagsNotIn: excludeIds } : {}),
  };
};
