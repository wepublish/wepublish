import { CanGetArticle, CanGetPage, CanPreview } from '@wepublish/permissions';
import { ToolContext } from './content-tool';
import { countWords, mainWords } from './words';

export type Unpublished = {
  id: string;
  hidden?: boolean;
  published?: { id: string } | null;
  latest?: {
    title?: string | null;
    preTitle?: string | null;
    lead?: string | null;
    description?: string | null;
    publishedAt?: string | null;
    createdAt?: string | null;
    authors?: { author: { name: string } }[];
  } | null;
};

export type FoundUnpublished = {
  type: 'article' | 'page';
  status: 'draft' | 'scheduled';
  node: Unpublished;
};

type List = { nodes: Unpublished[] };

const TAKE = 100;

export const SEARCH_UNPUBLISHED = /* GraphQL */ `
  query SearchUnpublished(
    $take: Int!
    $withArticles: Boolean!
    $drafts: ArticleFilter
    $planned: ArticleFilter
    $withPages: Boolean!
    $draftPages: PageFilter
    $plannedPages: PageFilter
  ) {
    drafts: articles(filter: $drafts, sort: ModifiedAt, take: $take)
      @include(if: $withArticles) {
      nodes {
        ...UnpublishedArticle
      }
    }
    planned: articles(filter: $planned, sort: ModifiedAt, take: $take)
      @include(if: $withArticles) {
      nodes {
        ...UnpublishedArticle
      }
    }
    draftPages: pages(filter: $draftPages, sort: ModifiedAt, take: $take)
      @include(if: $withPages) {
      nodes {
        ...UnpublishedPage
      }
    }
    plannedPages: pages(filter: $plannedPages, sort: ModifiedAt, take: $take)
      @include(if: $withPages) {
      nodes {
        ...UnpublishedPage
      }
    }
  }
  fragment UnpublishedArticle on Article {
    id
    hidden
    published {
      id
    }
    latest {
      title
      preTitle
      lead
      publishedAt
      createdAt
      authors {
        author {
          name
        }
      }
    }
  }
  fragment UnpublishedPage on Page {
    id
    hidden
    published {
      id
    }
    latest {
      title
      description
      publishedAt
      createdAt
    }
  }
`;

export const maySeeUnpublished = (
  type: 'article' | 'page',
  { can }: Pick<ToolContext, 'can'>
) => can(CanPreview) && can(type === 'article' ? CanGetArticle : CanGetPage);

export function unpublishedSearch(
  query: string,
  {
    articles,
    pages,
    status,
    filter,
  }: {
    articles: boolean;
    pages: boolean;
    status?: FoundUnpublished['status'];
    filter: { authors?: string[]; tags?: string[] };
  },
  context: ToolContext
) {
  const words = mainWords(query);
  const withArticles = articles && maySeeUnpublished('article', context);
  const withPages = pages && maySeeUnpublished('page', context);
  const { tags } = filter;

  if ((!withArticles && !withPages) || !words.length) {
    return undefined;
  }

  let full = false;
  const read = async (title?: string) => {
    const wanted = { includeHidden: true, ...(title && { title }) };
    const { data } = await context.ask<
      Partial<
        Record<'drafts' | 'planned' | 'draftPages' | 'plannedPages', List>
      >
    >(SEARCH_UNPUBLISHED, {
      take: TAKE,
      withArticles,
      drafts: { ...wanted, ...filter, draft: true },
      planned: { ...wanted, ...filter, pending: true },
      withPages,
      draftPages: { ...wanted, ...(tags && { tags }), draft: true },
      plannedPages: { ...wanted, ...(tags && { tags }), pending: true },
    });
    full ||= Object.values(data).some(
      list => (list?.nodes.length ?? 0) >= TAKE
    );
    const of = (
      type: FoundUnpublished['type'],
      status: FoundUnpublished['status'],
      list: List | undefined
    ) => (list?.nodes ?? []).map(node => ({ type, status, node }));
    const all: FoundUnpublished[] = [
      ...of('article', 'draft', data.drafts),
      ...of('article', 'scheduled', data.planned),
      ...of('page', 'draft', data.draftPages),
      ...of('page', 'scheduled', data.plannedPages),
    ];
    const seen = new Set<string>();

    return all
      .filter(found => !status || found.status === status)
      .filter(({ type, node }) => {
        const key = `${type}:${node.id}`;

        return !seen.has(key) && !!seen.add(key);
      })
      .map(found => {
        const { title, preTitle, lead, description, authors } =
          found.node.latest ?? {};

        return {
          ...found,
          count: countWords(words, [
            title,
            preTitle,
            lead,
            description,
            ...(authors ?? []).map(({ author }) => author.name),
          ]),
        };
      });
  };

  return {
    full: () => full,
    withAllWords: async (): Promise<FoundUnpublished[]> =>
      (await read(words[0])).filter(({ count }) => count === words.length),
    withSomeWords: async (): Promise<FoundUnpublished[]> =>
      (await read())
        .filter(({ count }) => count > 0)
        .sort((a, b) => b.count - a.count),
  };
}
