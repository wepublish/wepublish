import { CanGetArticle, CanGetPage, CanPreview } from '@wepublish/permissions';
import { OperationRefused } from '../graphql/operation-guard';
import { ContentTool, ToolContext, withoutEmpty } from './content-tool';
import { DayRange, localTime, rangeOf } from './days';
import {
  CONTENT_TYPES,
  ContentType,
  editorLink,
  SEARCH_TYPES,
  websiteLink,
} from './links';
import { findAuthors, findTag, FIND_AUTHOR, FIND_TAG } from './people-and-tags';
import { SEARCH_IMAGES, searchImages } from './search-images';
import {
  FoundUnpublished,
  SEARCH_UNPUBLISHED,
  unpublishedSearch,
} from './search-unpublished';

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
  status?: string;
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
const UNPUBLISHED_BESIDES = 3;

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
  } satisfies Record<(typeof CONTENT_TYPES)[number], Hit[] | undefined>;
};

const unpublishedHit = (
  { type, status, node }: FoundUnpublished,
  context: ToolContext
): Hit => {
  const { title, lead, description, publishedAt, createdAt, authors } =
    node.latest ?? {};

  return withoutEmpty({
    id: `${type}:${node.id}`,
    title: title?.trim() || '(without title)',
    url: editorLink(type, node.id, context),
    status: node.published ? 'published' : status,
    published_at: localTime(publishedAt, context.timeZone),
    saved_at: publishedAt ? undefined : localTime(createdAt, context.timeZone),
    hidden: node.hidden,
    authors: authors?.map(({ author }) => author.name).join(', '),
    text: shortened(lead ?? description),
  });
};

const aboutUnpublished = (found: FoundUnpublished[], start: string) =>
  [
    start,
    found.some(({ node }) => !node.published) &&
      'Those with status draft or scheduled are not published yet: readers do not see them.',
    found.some(({ node }) => node.published) &&
      'Those with status published are online; only their newer draft, which readers do not see yet, has the words.',
  ]
    .filter(Boolean)
    .join(' ');

const besides = (found: FoundUnpublished[]) =>
  `Not published yet: ${found
    .slice(0, UNPUBLISHED_BESIDES)
    .map(
      ({ type, status, node }) =>
        `"${node.latest?.title?.trim() || '(without title)'}" (${type}:${node.id})${status === 'scheduled' ? ', scheduled' : ''}`
    )
    .join(
      '; '
    )}${found.length > UNPUBLISHED_BESIDES ? ` and ${found.length - UNPUBLISHED_BESIDES} more: search with status: draft` : ''}.`;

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

const onlyExcludes = (query: string) => {
  const groups: { words: number; wanted: boolean }[] = [
    { words: 0, wanted: false },
  ];
  let negated = false;

  for (const token of query.match(/"[^"]*"?|[^\s"]+/g) ?? []) {
    const group = groups[groups.length - 1];

    if (/^or$/i.test(token) && group.words) {
      groups.push({ words: 0, wanted: false });
      negated = false;
      continue;
    }

    const [, dashes, rest] = /^(-*)([\s\S]*)$/.exec(token) ?? [];

    if (dashes && !rest) {
      negated = true;
      continue;
    }

    if (/[\p{L}\p{N}]/u.test(rest)) {
      group.words++;
      group.wanted ||= !negated && !dashes;
    }

    negated = false;
  }

  const used = groups.filter(({ words }) => words);

  return used.length > 0 && used.some(({ wanted }) => !wanted);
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

  if (input.type === 'image') {
    return (await searchImages(input, context)) as SearchOutput;
  }

  const has = (type: ContentType) => kinds.includes(type);
  const range = rangeOf(input, now, timeZone);

  if (live && (has('article') || has('page')) && onlyExcludes(query)) {
    throw new OperationRefused(
      'A word with - in front only leaves out texts that have it, and the search needs a word that must be in the text, on each side of "or" too. Add a word that must be in the text, e.g. "Gemeinderat -Budget", and search again.'
    );
  }

  if (
    !live &&
    !(can(CanPreview) && can(has('page') ? CanGetPage : CanGetArticle))
  ) {
    throw new OperationRefused(
      'The signed-in person may not see drafts. Search without `status`.'
    );
  }

  const byAuthor =
    input.author?.trim() ? await findAuthors(input.author, context) : undefined;
  const authors = byAuthor?.ids;
  const tags =
    input.tag?.trim() ?
      [await findTag(input.tag, kinds[0], context)]
    : undefined;

  const take = kinds.length > 1 ? ARTICLES_AMONG_ALL : ONE_KIND;
  const takeOthers = kinds.length > 1 ? OTHERS_AMONG_ALL : ONE_KIND;
  const afterMixed = !input.type && kindsOf({ ...input, page: 1 }).length > 1;
  const skip =
    afterMixed && page > 1 ?
      ARTICLES_AMONG_ALL + (page - 2) * ONE_KIND
    : (page - 1) * ONE_KIND;
  const again = (changes: Partial<SearchInput>) => {
    const { query, ...others } = input;

    return JSON.stringify({
      query,
      ...withoutEmpty({ ...others, ...changes }),
    });
  };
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
      skip,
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
  const notes: string[] = byAuthor?.note ? [byAuthor.note] : [];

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

    const inTitles = titled.articles?.totalCount ?? 0;

    if (tagged?.totalCount) {
      notes.push(
        `${tagged.totalCount} article${tagged.totalCount === 1 ? ' has' : 's have'} the tag "${tag?.tag?.trim()}": for only these search with tag: "${tag?.tag?.trim()}".`
      );
    }

    if (inTitles > take) {
      notes.push(
        `${inTitles} articles have "${title}" in the title, not all are listed. Narrow it down with from and to.`
      );
    } else if (nodes.length > take && !tagged?.totalCount) {
      notes.push(
        'More articles fit than are listed. Narrow it down with from and to.'
      );
    }

    isWidened = true;
    found.articles = {
      totalCount: Math.max(
        found.articles.totalCount,
        Math.min(nodes.length, take)
      ),
      nodes: nodes.slice(0, take),
    };
  }

  const listed = () =>
    Object.values(hitsIn(found, live, context)).flatMap(list => list ?? []);
  let hits = listed();
  const loose = live && (has('article') || has('page')) && anyWord(query);
  const firstKinds = page > 1 ? kindsOf({ ...input, page: 1 }) : kinds;
  const draftsAtOnce = firstKinds.length > 1 ? ARTICLES_AMONG_ALL : ONE_KIND;
  const unpublished =
    (
      !range.from &&
      !range.before &&
      (page === 1 ?
        live || !hits.length
      : !Object.values(totalsIn(found)).some(Boolean))
    ) ?
      unpublishedSearch(
        query,
        {
          articles: firstKinds.includes('article'),
          pages: firstKinds.includes('page'),
          ...(status !== 'published' && { status }),
          filter: {
            ...(authors && { authors }),
            ...(tags && { tags }),
          },
        },
        context
      )
    : undefined;
  const fitting = (await unpublished?.withAllWords()) ?? [];
  const listUnpublished = (found: FoundUnpublished[]) =>
    found.map(node => unpublishedHit(node, context));

  if (hits.length) {
    const others = fitting.filter(({ node }) => !node.published);

    if (others.length) {
      notes.push(besides(others));
    }
  } else if (fitting.length) {
    const shown = fitting.slice((page - 1) * draftsAtOnce, page * draftsAtOnce);
    const last = Math.ceil(fitting.length / draftsAtOnce);

    return withoutEmpty({
      results: listUnpublished(shown),
      total: Object.fromEntries(
        (['article', 'page'] as const)
          .map(type => [type, fitting.filter(hit => hit.type === type).length])
          .filter(([, count]) => count)
      ),
      note: [
        shown.length > 0 && byAuthor?.note,
        !shown.length &&
          `Page ${page} is past the end: all ${fitting.length} are on ${last > 1 ? `pages 1 to ${last}` : 'page 1'}. Do not search further.`,
        shown.length > 0 &&
          (live || shown.some(({ node }) => node.published)) &&
          aboutUnpublished(
            shown,
            live ? 'Nothing published has these words.' : ''
          ),
        unpublished?.full() && `At least ${fitting.length} fit, perhaps more.`,
      ]
        .filter(Boolean)
        .join(' '),
      next:
        fitting.length > page * draftsAtOnce &&
        `There are more: call search with ${again({ page: page + 1 })}.`,
    }) as SearchOutput;
  }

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

  if (!hits.length && page === 1) {
    const similar = (await unpublished?.withSomeWords()) ?? [];

    if (similar.length) {
      const shown = similar.slice(0, Math.min(take, ARTICLES_AMONG_ALL));

      return {
        results: listUnpublished(shown),
        total: {},
        note: [
          byAuthor?.note,
          aboutUnpublished(
            shown,
            'Nothing has all of the words. These have some of the words.'
          ),
        ]
          .filter(Boolean)
          .join(' '),
      };
    }
  }

  const total = totalsIn(found);
  const all = kinds.length === 1 ? (total[kinds[0]] ?? 0) : 0;
  const pages =
    afterMixed && all > ARTICLES_AMONG_ALL ?
      1 + Math.ceil((all - ARTICLES_AMONG_ALL) / ONE_KIND)
    : Math.max(1, Math.ceil(all / ONE_KIND));
  const note =
    hits.length ? notes.join(' ')
    : page > 1 ?
      `Page ${page} is past the end${all ? `: all ${all} are on ${pages === 1 ? 'page 1' : `pages 1 to ${pages}`}` : ''}. Do not search further.`
    : `Nothing found${unpublished ? ', not among the drafts either' : ''}. Templates, articles that partner media offer, events of other agendas to take over and what is new in We.Publish itself are not in search: find them with get_schema (search: "template", "peer", "agenda import", "changelog"). Otherwise try once more with one other word${input.type ? ' or without `type`' : ''}; if that finds nothing either, tell the person instead of searching on.`;
  const withMore = kinds.filter(type =>
    kinds.length === 1 ?
      !isWidened && all > skip + hits.length
    : (total[type] ?? 0) > (type === 'article' ? take : takeOthers)
  );

  return withoutEmpty({
    results: hits,
    total,
    note,
    next:
      kinds.length === 1 ?
        withMore.length > 0 &&
        `There are more: call search with ${again({ page: page + 1 })}.`
      : withMore
          .map(
            type =>
              `More ${type}s: call search with ${again(type === 'article' ? { page: 2 } : { type })}.`
          )
          .join(' '),
  }) as SearchOutput;
}

export const search: ContentTool<SearchInput, SearchOutput> = {
  name: 'search',
  title: 'Search articles and other content',
  description:
    'Finds articles, pages, events, authors and tags of this news site, newest first, and with type: image the images of its library. An empty `query` lists the newest articles, with type: event the next events. Each result has the total number of hits, so it also answers "how many articles". Read a result in full with fetch.',
  inputSchema: {
    type: 'object',
    properties: {
      query: {
        type: 'string',
        maxLength: 300,
        default: '',
        description:
          'Words or a topic, e.g. "Gemeinderat Budget" or "Verkehr". Empty for the newest.',
      },
      type: {
        type: 'string',
        enum: [...SEARCH_TYPES],
        description:
          'Only this kind of content; image: the library of images. Left out: all kinds except images.',
      },
      author: {
        type: 'string',
        maxLength: 200,
        description:
          'Only articles by this author: the name, or author:<id> for exactly one. A name that several authors share finds the articles of all of them.',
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
          'Left out: what is published, and drafts only if nothing published fits. draft: unpublished work; scheduled: planned for later.',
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
            status: { type: 'string' },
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
  documents: [
    SEARCH,
    WIDER,
    SEARCH_IMAGES,
    SEARCH_UNPUBLISHED,
    FIND_AUTHOR,
    FIND_TAG,
  ],
  run,
};
