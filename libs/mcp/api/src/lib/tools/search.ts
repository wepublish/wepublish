import { CanGetArticle, CanGetPage, CanPreview } from '@wepublish/permissions';
import { OperationRefused } from '../graphql/operation-guard';
import { ContentTool, ToolContext, withoutEmpty } from './content-tool';
import { DayRange, localTime, rangeOf } from './days';
import { CONTENT_TYPES, ContentType, editorLink, websiteLink } from './links';
import { findAuthor, findTag, FIND_AUTHOR, FIND_TAG } from './people-and-tags';

const STATUSES = ['published', 'draft', 'scheduled'] as const;

export type SearchInput = {
  query: string;
  type?: ContentType;
  author?: string;
  tag?: string;
  from?: string;
  to?: string;
  status?: (typeof STATUSES)[number];
  page?: number;
};

export type Hit = {
  id: string;
  title: string;
  url: string;
  published_at?: string;
  saved_at?: string;
  starts_at?: string;
  ends_at?: string;
  hidden?: boolean;
  authors?: string;
  text?: string;
};

export type SearchOutput = {
  results: Hit[];
  total: Partial<Record<ContentType, number>>;
  note?: string;
  next?: string;
};

type Revision = {
  title?: string | null;
  preTitle?: string | null;
  lead?: string | null;
  description?: string | null;
  publishedAt?: string | null;
  createdAt?: string | null;
  authors?: { author: { name: string } }[];
};

type Content = {
  id: string;
  url?: string | null;
  hidden?: boolean;
  published?: Revision | null;
  latest?: Revision | null;
};

type List<Node> = { totalCount: number; nodes: Node[] };

type Found = {
  articles?: List<Content>;
  phrase?: { pages: List<Content> };
  pages?: List<Content>;
  events?: List<{
    id: string;
    url?: string | null;
    name: string;
    lead?: string | null;
    location?: string | null;
    startsAt: string;
    endsAt?: string | null;
  }>;
  authors?: List<{
    id: string;
    url?: string | null;
    name: string;
    jobTitle?: string | null;
  }>;
  tags?: List<{
    id: string;
    url?: string | null;
    tag?: string | null;
    type: string;
  }>;
};

const ONE_KIND = 20;
const ARTICLES_AMONG_ALL = 10;
const OTHERS_AMONG_ALL = 3;
const LEAD_LENGTH = 300;

const SEARCH = /* GraphQL */ `
  query Search(
    $live: Boolean!
    $take: Int!
    $takeOthers: Int!
    $skip: Int!
    $withArticles: Boolean!
    $articleFilter: ArticleFilter
    $articleSort: ArticleSort
    $withPhrase: Boolean!
    $phrase: String!
    $withPages: Boolean!
    $pageFilter: PageFilter
    $pageSort: PageSort
    $withEvents: Boolean!
    $eventFilter: EventFilter
    $eventOrder: SortOrder
    $withAuthors: Boolean!
    $authorFilter: AuthorFilter
    $withTags: Boolean!
    $tagFilter: TagFilter
  ) {
    articles(
      filter: $articleFilter
      sort: $articleSort
      take: $take
      skip: $skip
    ) @include(if: $withArticles) {
      totalCount
      nodes {
        id
        url
        hidden
        published @include(if: $live) {
          ...ArticleHit
        }
        latest @skip(if: $live) {
          ...ArticleHit
        }
      }
    }
    phrase(query: $phrase, take: $takeOthers, skip: $skip)
      @include(if: $withPhrase) {
      pages {
        totalCount
        nodes {
          ...PageHit
        }
      }
    }
    pages(filter: $pageFilter, sort: $pageSort, take: $takeOthers, skip: $skip)
      @include(if: $withPages) {
      totalCount
      nodes {
        ...PageHit
      }
    }
    events(
      filter: $eventFilter
      order: $eventOrder
      take: $takeOthers
      skip: $skip
    ) @include(if: $withEvents) {
      totalCount
      nodes {
        id
        url
        name
        lead
        location
        startsAt
        endsAt
      }
    }
    authors(
      filter: $authorFilter
      sort: Name
      order: Ascending
      take: $takeOthers
      skip: $skip
    ) @include(if: $withAuthors) {
      totalCount
      nodes {
        id
        url
        name
        jobTitle
      }
    }
    tags(
      filter: $tagFilter
      sort: Tag
      order: Ascending
      take: $takeOthers
      skip: $skip
    ) @include(if: $withTags) {
      totalCount
      nodes {
        id
        url
        tag
        type
      }
    }
  }
  fragment ArticleHit on ArticleRevision {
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
  fragment PageHit on Page {
    id
    url
    hidden
    published @include(if: $live) {
      ...PageRevisionHit
    }
    latest @skip(if: $live) {
      ...PageRevisionHit
    }
  }
  fragment PageRevisionHit on PageRevision {
    title
    description
    publishedAt
    createdAt
  }
`;

const WIDER = /* GraphQL */ `
  query SearchWider(
    $live: Boolean!
    $take: Int!
    $articleSort: ArticleSort
    $withArticles: Boolean!
    $articleFilter: ArticleFilter
    $withTags: Boolean!
    $tagFilter: TagFilter
  ) {
    articles(filter: $articleFilter, sort: $articleSort, take: $take)
      @include(if: $withArticles) {
      totalCount
      nodes {
        id
        url
        hidden
        published @include(if: $live) {
          ...WiderHit
        }
        latest @skip(if: $live) {
          ...WiderHit
        }
      }
    }
    tags(filter: $tagFilter, sort: Tag, order: Ascending, take: 100)
      @include(if: $withTags) {
      nodes {
        id
        tag
      }
    }
  }
  fragment WiderHit on ArticleRevision {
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
`;

const shortened = (text: string | null | undefined) => {
  const line = text?.replace(/\s+/g, ' ').trim();

  return line && line.length > LEAD_LENGTH ?
      `${line.slice(0, LEAD_LENGTH).trimEnd()}…`
    : line;
};

const APPLIES: Partial<Record<keyof SearchInput, ContentType[]>> = {
  author: ['article'],
  tag: ['article', 'page', 'event'],
  from: ['article', 'page', 'event'],
  to: ['article', 'page', 'event'],
  status: ['article', 'page'],
};

const kindsOf = (input: SearchInput): ContentType[] => {
  const filters = (Object.keys(APPLIES) as (keyof typeof APPLIES)[]).filter(
    name =>
      input[name]?.toString().trim() &&
      !(name === 'status' && input.status === 'published')
  );

  if (!input.type) {
    return filters.length || !input.query.trim() || (input.page ?? 1) > 1 ?
        ['article']
      : [...CONTENT_TYPES];
  }

  for (const name of filters) {
    if (!APPLIES[name]?.includes(input.type)) {
      throw new OperationRefused(
        `\`${name}\` works only with type ${APPLIES[name]?.join(' or ')}, not with ${input.type}. Leave one of them out.`
      );
    }
  }

  return [input.type];
};

const publishedIn = ({ from, before }: DayRange) => ({
  ...(from && {
    publicationDateFrom: {
      comparison: 'GreaterThanOrEqual',
      date: from.toISOString(),
    },
  }),
  ...(before && {
    publicationDateTo: { comparison: 'LowerThan', date: before.toISOString() },
  }),
});

const hitsIn = (found: Found, live: boolean, context: ToolContext) => {
  const { timeZone } = context;
  const content =
    (type: 'article' | 'page') =>
    ({ id, url, hidden, published, latest }: Content): Hit => {
      const revision = (live ? published : latest) ?? {};

      return withoutEmpty({
        id: `${type}:${id}`,
        title: revision.title?.trim() || '(without title)',
        url:
          (live && websiteLink(url, context)) || editorLink(type, id, context),
        published_at: localTime(revision.publishedAt, timeZone),
        saved_at:
          revision.publishedAt ? undefined : (
            localTime(revision.createdAt, timeZone)
          ),
        hidden,
        authors: revision.authors?.map(({ author }) => author.name).join(', '),
        text: shortened(revision.lead ?? revision.description),
      });
    };

  return {
    article: found.articles?.nodes.map(content('article')),
    page: (found.pages ?? found.phrase?.pages)?.nodes.map(content('page')),
    event: found.events?.nodes.map(
      ({ id, url, name, lead, location, startsAt, endsAt }) =>
        withoutEmpty({
          id: `event:${id}`,
          title: name,
          url: websiteLink(url, context) ?? editorLink('event', id, context),
          starts_at: localTime(startsAt, timeZone),
          ends_at: localTime(endsAt, timeZone),
          text: [location, shortened(lead)].filter(Boolean).join(' – '),
        })
    ),
    author: found.authors?.nodes.map(({ id, url, name, jobTitle }) =>
      withoutEmpty({
        id: `author:${id}`,
        title: name,
        url: websiteLink(url, context) ?? editorLink('author', id, context),
        text: jobTitle,
      })
    ),
    tag: found.tags?.nodes.map(({ id, url, tag, type }) =>
      withoutEmpty({
        id: `tag:${id}`,
        title: tag?.trim() || '(without name)',
        url: websiteLink(url, context) ?? `${context.editorURL}/articles/tags`,
        text: `Tag for: ${type.toLowerCase()}`,
      })
    ),
  } satisfies Record<ContentType, Hit[] | undefined>;
};

const totalsIn = (found: Found) =>
  Object.fromEntries(
    Object.entries({
      article: found.articles,
      page: found.pages ?? found.phrase?.pages,
      event: found.events,
      author: found.authors,
      tag: found.tags,
    })
      .filter(([, list]) => list)
      .map(([type, list]) => [type, list?.totalCount])
  ) as SearchOutput['total'];

const asOneWord = (query: string) => {
  const words = query.split(/\s+/);

  return words.length < 3 && query.length > 2 && !query.includes('"') ?
      words.join('')
    : undefined;
};

const anyWord = (query: string) => {
  const words = query.trim().split(/\s+/);

  return words.length > 1 && !/["-]|\bor\b/i.test(query) ?
      words.join(' or ')
    : undefined;
};

async function run(
  input: SearchInput,
  context: ToolContext
): Promise<SearchOutput> {
  const { ask, can, now, timeZone } = context;
  const { status = 'published', page = 1 } = input;
  const query = input.query.trim();
  const live = status === 'published';
  const kinds = kindsOf(input);
  const has = (type: ContentType) => kinds.includes(type);
  const range = rangeOf(input, now, timeZone);

  if (
    !live &&
    !(can(CanPreview) && can(has('page') ? CanGetPage : CanGetArticle))
  ) {
    throw new OperationRefused(
      'The signed-in person may not see drafts. Search without `status`.'
    );
  }

  const authors =
    input.author?.trim() ?
      [await findAuthor(input.author, context)]
    : undefined;
  const tags =
    input.tag?.trim() ?
      [await findTag(input.tag, kinds[0], context)]
    : undefined;

  const take = kinds.length > 1 ? ARTICLES_AMONG_ALL : ONE_KIND;
  const takeOthers = kinds.length > 1 ? OTHERS_AMONG_ALL : ONE_KIND;
  const pagesByPhrase =
    live && !!query && !tags && !range.from && !range.before;
  const state = {
    includeHidden: true,
    ...(live && { published: true }),
    ...(status === 'draft' && { draft: true }),
    ...(status === 'scheduled' && { pending: true }),
  };
  const articleSort = live ? 'PublishedAt' : 'ModifiedAt';
  const articleFilter = {
    ...state,
    ...publishedIn(range),
    ...(authors && { authors }),
    ...(tags && { tags }),
  };
  const soonestFirst = (words: string) =>
    !words || !!range.from || !!range.before;
  const find = async (words: string) => {
    const { data } = await ask<Found>(SEARCH, {
      live,
      take,
      takeOthers,
      skip: (page - 1) * ONE_KIND,
      withArticles: has('article'),
      articleFilter: {
        ...articleFilter,
        ...(words && (live ? { body: words } : { title: words })),
      },
      articleSort,
      withPhrase: has('page') && pagesByPhrase,
      phrase: words,
      withPages: has('page') && !pagesByPhrase,
      pageFilter: {
        ...state,
        ...publishedIn(range),
        ...(words && { title: words }),
        ...(tags && { tags }),
      },
      pageSort: live ? 'PublishedAt' : 'ModifiedAt',
      withEvents: has('event'),
      eventFilter: {
        ...(words && { name: words }),
        ...(tags && { tags }),
        ...(range.from && { from: range.from.toISOString() }),
        ...(range.before && {
          to: new Date(range.before.getTime() - 1).toISOString(),
        }),
        ...(!words && !range.from && !range.before && { upcomingOnly: true }),
      },
      eventOrder: soonestFirst(words) ? 'Ascending' : 'Descending',
      withAuthors: has('author'),
      authorFilter: { ...(words && { name: words }) },
      withTags: has('tag'),
      tagFilter: { ...(words && { tag: words }) },
    });

    return data;
  };

  const wider = async (
    filter: Record<string, unknown> | undefined,
    withTags: boolean
  ) => {
    const { data } = await ask<{
      articles?: List<Content>;
      tags?: { nodes: { id: string; tag?: string | null }[] };
    }>(WIDER, {
      live,
      take,
      articleSort,
      withArticles: !!filter,
      articleFilter: { ...articleFilter, ...filter },
      withTags,
      tagFilter: { tag: query, type: 'Article' },
    });

    return data;
  };

  let found = await find(query);
  let isWidened = false;
  const notes: string[] = [];

  if (
    query &&
    !tags &&
    page === 1 &&
    has('article') &&
    found.articles &&
    found.articles.nodes.length < take
  ) {
    const title = asOneWord(query);
    const titled = await wider(live && title ? { title } : undefined, true);
    const tag = titled.tags?.nodes.find(
      ({ tag }) => tag?.trim().toLowerCase() === query.toLowerCase()
    );
    const tagged = tag && (await wider({ tags: [tag.id] }, false)).articles;
    const nodes = [
      ...new Map(
        [
          ...found.articles.nodes,
          ...(titled.articles?.nodes ?? []),
          ...(tagged?.nodes ?? []),
        ].map(node => [node.id, node] as const)
      ).values(),
    ];

    if (tagged?.totalCount) {
      notes.push(
        `${tagged.totalCount} article${tagged.totalCount === 1 ? ' has' : 's have'} the tag "${tag?.tag?.trim()}": for only these search with tag: "${tag?.tag?.trim()}".`
      );
    }

    isWidened = true;
    found.articles = {
      totalCount: Math.max(
        nodes.length,
        found.articles.totalCount,
        titled.articles?.totalCount ?? 0,
        tagged?.totalCount ?? 0
      ),
      nodes: nodes.slice(0, take),
    };
  }

  const listed = () =>
    Object.values(hitsIn(found, live, context)).flatMap(list => list ?? []);
  let hits = listed();
  const loose = live && (has('article') || has('page')) && anyWord(query);

  if (
    !hits.length &&
    loose &&
    !Object.values(totalsIn(found) ?? {}).some(Boolean)
  ) {
    found = await find(loose);
    isWidened = false;
    hits = listed();
    notes.push(
      'Nothing has all of the words, so these are the ones with any of them.'
    );
  }

  if (input.type === 'event' && hits.length && soonestFirst(query)) {
    notes.push('The next one first.');
  }

  const total = totalsIn(found);
  const note =
    hits.length ?
      notes.join(' ')
    : `Nothing found. Try fewer or other words${input.type ? ' or leave out `type`' : ''}${live ? '' : '; drafts are found by words of their title only'}.`;

  const more =
    kinds.length === 1 ?
      !isWidened && (total[kinds[0]] ?? 0) > page * ONE_KIND
    : kinds.some(
        type => (total[type] ?? 0) > (type === 'article' ? take : takeOthers)
      );

  return withoutEmpty({
    results: hits,
    total,
    note,
    next:
      !more ? undefined
      : kinds.length === 1 ?
        `There are more: search again with page: ${page + 1}.`
      : 'There are more of one kind: search again with type (article, page, event, author or tag).',
  }) as SearchOutput;
}

export const search: ContentTool<SearchInput, SearchOutput> = {
  name: 'search',
  title: 'Search articles and other content',
  description:
    'Finds articles, pages, events, authors and tags of this news site, newest first. An empty `query` lists the newest articles, with type: event the next events. Each result has the total number of hits, so it also answers "how many articles". Read a result in full with fetch.',
  inputSchema: {
    type: 'object',
    properties: {
      query: {
        type: 'string',
        maxLength: 300,
        description:
          'Words or a topic, e.g. "Gemeinderat Budget" or "Verkehr". Empty for the newest.',
      },
      type: {
        type: 'string',
        enum: [...CONTENT_TYPES],
        description: 'Only this kind of content. Left out: all kinds.',
      },
      author: {
        type: 'string',
        maxLength: 200,
        description: 'Only articles by this author: the name.',
      },
      tag: {
        type: 'string',
        maxLength: 200,
        description: 'Only content with this tag: the name.',
      },
      from: {
        type: 'string',
        maxLength: 40,
        description:
          'First day, e.g. 2026-11-03, 2026-11 or 2026. Articles and pages: when published; events: when they take place.',
      },
      to: {
        type: 'string',
        maxLength: 40,
        description: 'Last day, included. 2026-11 means until the end of it.',
      },
      status: {
        type: 'string',
        enum: [...STATUSES],
        description:
          'Left out: only what is published. draft: unpublished work, found by words of the title only.',
      },
      page: {
        type: 'integer',
        minimum: 1,
        maximum: 500,
        description: 'Further results, if an answer says that there are more.',
      },
    },
    required: ['query'],
    additionalProperties: false,
  },
  outputSchema: {
    type: 'object',
    properties: {
      results: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            id: { type: 'string', description: 'For fetch.' },
            title: { type: 'string' },
            url: { type: 'string' },
            published_at: { type: 'string' },
            saved_at: { type: 'string' },
            starts_at: { type: 'string' },
            ends_at: { type: 'string' },
            hidden: { type: 'boolean' },
            authors: { type: 'string' },
            text: { type: 'string' },
          },
          required: ['id', 'title', 'url'],
        },
      },
      total: { type: 'object', additionalProperties: { type: 'integer' } },
      note: { type: 'string' },
      next: { type: 'string' },
    },
    required: ['results'],
  },
  documents: [SEARCH, WIDER, FIND_AUTHOR, FIND_TAG],
  run,
};
