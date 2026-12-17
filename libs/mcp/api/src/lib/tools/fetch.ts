import {
  CanGetArticle,
  CanGetImage,
  CanGetPage,
  CanPreview,
} from '@wepublish/permissions';
import { renderBlocks, StoredBlock } from '../content/content-markdown';
import { OperationRefused } from '../graphql/operation-guard';
import {
  FETCH_ARTICLE,
  FETCH_AUTHOR,
  FETCH_EVENT,
  FETCH_IMAGE,
  FETCH_PAGE,
  FETCH_TAG,
  NEWEST_ARTICLES,
} from './content-documents';
import { ContentTool, ToolContext, withoutEmpty } from './content-tool';
import { localTime } from './days';
import {
  editorLink,
  markdownLink,
  Reference,
  referenceOf,
  websiteLink,
} from './links';
import { FoundImage, imageTitle } from './search-images';
import { TeaserBlock, teasersOf } from './teasers';

export type FetchInput = {
  id: string;
  version?: 'published' | 'draft';
  part?: number;
};

export type FetchOutput = {
  id: string;
  title: string;
  url: string;
  metadata: Record<string, string>;
  note?: string;
  text: string;
};

type Picture = Pick<
  FoundImage,
  'id' | 'title' | 'description' | 'filename' | 'source'
>;

export type Revision = {
  id: string;
  title?: string | null;
  seoTitle?: string | null;
  preTitle?: string | null;
  lead?: string | null;
  description?: string | null;
  publishedAt?: string | null;
  createdAt?: string;
  image?: Picture | null;
  authors?: { role?: string | null; author: { id: string; name: string } }[];
  blocks?: StoredBlock[];
  teasers?: TeaserBlock[];
};

type Tag = { id?: string; tag?: string | null };

export type Content = {
  id: string;
  url?: string | null;
  hidden?: boolean;
  tags?: Tag[];
  published?: Revision | null;
  pending?: Revision | null;
  latest: Revision;
};

const PART_LENGTH = 25_000;
const PART_BYTES = 28_000;
const LEAST_PART_BYTES = 2_000;
const NOTE_BYTES = 600;
const MOST_PICTURES = 40;
const MOST_OF_A_TITLE = 120;

const namesOf = (tags: Tag[] | null | undefined) =>
  tags
    ?.map(({ tag }) => tag)
    .filter(Boolean)
    .join(', ');

const pictureLine = (picture: Picture) =>
  [
    imageTitle(picture).slice(0, MOST_OF_A_TITLE),
    ...(picture.source?.trim() ? [`Credit: ${picture.source.trim()}`] : []),
  ].join(' – ') + ` (image:${picture.id})`;

const picturesIn = (blocks: StoredBlock[] = []) =>
  blocks
    .flatMap(({ image }, index) =>
      image ? [`block ${index}: ${pictureLine(image as Picture)}`] : []
    )
    .slice(0, MOST_PICTURES)
    .join('; ');

export const markdownOf = (richText: unknown) =>
  richText ?
    renderBlocks([{ __typename: 'RichTextBlock', richText: richText as never }])
  : '';

const lengthOfPart = (text: string, room: number) => {
  let length = Math.min(text.length, PART_LENGTH);

  for (;;) {
    const bytes = Buffer.byteLength(JSON.stringify(text.slice(0, length)));

    if (bytes <= room) {
      return length;
    }

    length = Math.floor((length * room) / bytes) - 1;
  }
};

const partsOf = (text: string, room: number) => {
  const parts: string[] = [];
  let rest = text;

  for (
    let length = lengthOfPart(rest, room);
    length < rest.length;
    length = lengthOfPart(rest, room)
  ) {
    const piece = rest.slice(0, length + 2);
    const paragraph = piece.lastIndexOf('\n\n', length);
    const space = piece.slice(0, length + 1).search(/\s\S*$/);
    const end =
      paragraph > 0 ? paragraph
      : space > 0 ? space
      : length;

    parts.push(rest.slice(0, end).trimEnd());
    rest = rest.slice(end).trimStart();
  }

  return [...parts, rest];
};

export async function readContent(
  type: 'article' | 'page',
  reference: Pick<Reference, 'id' | 'slug'>,
  draft: boolean,
  { ask }: ToolContext,
  teasers = false
) {
  const { data } = await ask<{
    article?: Content | null;
    page?: Content | null;
  }>(type === 'article' ? FETCH_ARTICLE : FETCH_PAGE, {
    ...('id' in reference && { id: reference.id }),
    ...('slug' in reference && { slug: reference.slug }),
    draft,
    ...(teasers && { teasers }),
  });

  return data[type];
}

const contentOf = async (
  type: 'article' | 'page',
  reference: Reference,
  draft: boolean,
  context: ToolContext
): Promise<FetchOutput | undefined> => {
  const { can, timeZone, now } = context;
  let isDraft = draft;
  let content = await readContent(type, reference, draft, context, true);

  if (content && !draft && !content.published) {
    isDraft = true;
    content = await readContent(type, { id: content.id }, true, context, true);
  }

  const revision = isDraft ? content?.latest : content?.published;

  if (!content || !revision) {
    return undefined;
  }

  const { id, url, hidden, tags, published, pending, latest } = content;
  const isLive = revision.id === published?.id;
  const isNewest = revision.id === latest.id;
  const isSeenCompletely =
    can(CanPreview) && can(type === 'article' ? CanGetArticle : CanGetPage);

  return withoutEmpty({
    id: `${type}:${id}`,
    title: revision.title?.trim() || '(without title)',
    url:
      (published && websiteLink(url, context)) || editorLink(type, id, context),
    metadata: withoutEmpty({
      status:
        isLive ? 'published'
        : revision.publishedAt && new Date(revision.publishedAt) > now ?
          'scheduled'
        : 'draft',
      published_at: localTime(revision.publishedAt, timeZone),
      hidden: hidden && 'yes: not in lists and teasers',
      pre_title: revision.preTitle,
      lead: revision.lead ?? revision.description,
      authors: revision.authors
        ?.map(({ role, author }) =>
          role ? `${author.name} (${role})` : author.name
        )
        .join(', '),
      tags: namesOf(tags),
      image: revision.image && pictureLine(revision.image),
      images: picturesIn(revision.blocks),
      teasers: teasersOf(revision.teasers, context),
      revision: isNewest && isSeenCompletely ? revision.id : undefined,
      edit_url: editorLink(type, id, context),
    }),
    note: [
      !isNewest ?
        `This is what readers see. There is newer unpublished work from ${localTime(latest.createdAt, timeZone)}: read it with version: draft. Changes have to start from it.`
      : draft && isLive ? 'There is no newer draft: this is what readers see.'
      : undefined,
      pending &&
        pending.id !== revision.id &&
        `Another version is planned for ${localTime(pending.publishedAt, timeZone)}.`,
    ]
      .filter(Boolean)
      .join(' '),
    text: renderBlocks(revision.blocks ?? []),
  }) as FetchOutput;
};

const newestArticles = async (
  filter: Record<string, unknown>,
  all: { author: string } | { tag: string },
  { ask, timeZone, ...context }: ToolContext
) => {
  const { data } = await ask<{
    articles: { totalCount: number; nodes: Content[] };
  }>(NEWEST_ARTICLES, {
    filter: { ...filter, published: true, includeHidden: true },
  });
  const { nodes, totalCount } = data.articles;

  return nodes.length ?
      [
        `Newest of ${totalCount} articles:`,
        nodes
          .map(
            ({ id, url, published }) =>
              `- ${localTime(published?.publishedAt, timeZone)?.slice(0, 10)} ${markdownLink(published?.title ?? '(without title)', websiteLink(url, context))} (article:${id})`
          )
          .concat(
            totalCount > nodes.length ?
              [
                `All of them: call search with ${JSON.stringify({ query: '', ...all })}.`,
              ]
            : []
          )
          .join('\n'),
      ]
    : ['No articles yet.'];
};

const eventOf = async ({ id, slug }: Reference, context: ToolContext) => {
  const { timeZone } = context;
  const { data } = await context.ask<{
    event?: {
      id: string;
      url?: string | null;
      name: string;
      lead?: string | null;
      location?: string | null;
      status: string;
      startsAt: string;
      endsAt?: string | null;
      description?: unknown;
      tags?: Tag[] | null;
    } | null;
  }>(FETCH_EVENT, { id: id ?? slug });
  const { event } = data;

  return (
    event &&
    ({
      id: `event:${event.id}`,
      title: event.name,
      url:
        websiteLink(event.url, context) ??
        editorLink('event', event.id, context),
      metadata: withoutEmpty({
        status: event.status,
        starts_at: localTime(event.startsAt, timeZone),
        ends_at: localTime(event.endsAt, timeZone),
        location: event.location,
        lead: event.lead,
        tags: namesOf(event.tags),
        edit_url: editorLink('event', event.id, context),
      }),
      text: markdownOf(event.description),
    } as FetchOutput)
  );
};

const authorOf = async ({ id, slug }: Reference, context: ToolContext) => {
  const { data } = await context.ask<{
    author?: {
      id: string;
      url?: string | null;
      name: string;
      jobTitle?: string | null;
      bio?: unknown;
      links: { title: string; url: string }[];
      tags: Tag[];
    } | null;
  }>(FETCH_AUTHOR, id ? { id } : { slug });
  const { author } = data;

  return (
    author &&
    ({
      id: `author:${author.id}`,
      title: author.name,
      url:
        websiteLink(author.url, context) ??
        editorLink('author', author.id, context),
      metadata: withoutEmpty({
        job_title: author.jobTitle,
        tags: namesOf(author.tags),
        edit_url: editorLink('author', author.id, context),
      }),
      text: [
        markdownOf(author.bio),
        author.links
          .map(({ title, url }) => markdownLink(title, url))
          .join('\n'),
        ...(await newestArticles(
          { authors: [author.id] },
          { author: `author:${author.id}` },
          context
        )),
      ]
        .filter(Boolean)
        .join('\n\n'),
    } as FetchOutput)
  );
};

const tagOf = async ({ id, name, slug }: Reference, context: ToolContext) => {
  const { data } = await context.ask<{
    tag?: {
      id: string;
      url?: string | null;
      tag?: string | null;
      type: string;
      description?: unknown;
    } | null;
  }>(FETCH_TAG, id ? { id } : { tag: name ?? slug, type: 'Article' });
  const { tag } = data;

  return (
    tag &&
    ({
      id: `tag:${tag.id}`,
      title: tag.tag?.trim() || '(without name)',
      url:
        websiteLink(tag.url, context) ?? `${context.editorURL}/articles/tags`,
      metadata: { tag_for: tag.type.toLowerCase() },
      text: [
        markdownOf(tag.description),
        ...(tag.type === 'Article' ?
          await newestArticles(
            { tags: [tag.id] },
            { tag: `tag:${tag.id}` },
            context
          )
        : [
            `A tag for ${tag.type.toLowerCase()}s. List what has it with search, \`type\` and \`tag\`.`,
          ]),
      ]
        .filter(Boolean)
        .join('\n\n'),
    } as FetchOutput)
  );
};

const imageOf = async ({ id, slug }: Reference, context: ToolContext) => {
  if (!context.can(CanGetImage)) {
    throw new OperationRefused(
      'The signed-in person may not see the library of images. Tell them.'
    );
  }

  const { data } = await context.ask<{
    image?:
      | (FoundImage & {
          license?: string | null;
          link?: string | null;
          url: string;
          createdAt: string;
        })
      | null;
  }>(FETCH_IMAGE, { id: id ?? slug });
  const { image } = data;

  return (
    image &&
    ({
      id: `image:${image.id}`,
      title: imageTitle(image),
      url: editorLink('image', image.id, context),
      metadata: withoutEmpty({
        credit: image.source,
        license: image.license,
        link: image.link,
        size: `${image.width} × ${image.height}`,
        tags: image.tags.join(', '),
        uploaded_at: localTime(image.createdAt, context.timeZone),
        file: image.url,
      }),
      text: image.description?.trim() ?? '',
    } as FetchOutput)
  );
};

const READERS = {
  event: eventOf,
  author: authorOf,
  tag: tagOf,
  image: imageOf,
};

async function run(
  { id: given, version, part = 1 }: FetchInput,
  context: ToolContext
): Promise<FetchOutput> {
  const { can, editorURL, websiteURL } = context;
  const reference = referenceOf(given, context);

  if (!reference) {
    throw new OperationRefused(
      /^https?:/i.test(given.trim()) ?
        `This is not a link to content of this site. It reads links of ${websiteURL ?? 'the website'} and ${editorURL}; find the content with search otherwise.`
      : 'Send an id from search, such as article:…, page:…, event:…, author:…, tag:… or image:…, or a link of this site.'
    );
  }

  const { type } = reference;
  const mayPreview = (of: 'article' | 'page') =>
    can(CanPreview) && can(of === 'article' ? CanGetArticle : CanGetPage);
  const isDraft = (of: 'article' | 'page') => {
    if (version === 'draft' && !mayPreview(of)) {
      throw new OperationRefused(
        'The signed-in person may not see drafts. Read it without `version`.'
      );
    }

    return version ?
        version === 'draft'
      : given.trim().startsWith(`${editorURL}/`) && mayPreview(of);
  };

  const content =
    type && type !== 'article' && type !== 'page' ?
      await READERS[type](reference, context)
    : (type !== 'page' &&
        (await contentOf('article', reference, isDraft('article'), context))) ||
      (type !== 'article' &&
        (await contentOf('page', reference, isDraft('page'), context)));

  if (!content) {
    throw new OperationRefused(
      `There is no ${type ?? 'article or page'} "${given.trim().slice(0, 100)}", or it is not published and the person may not see it. Find the right id with search.`
    );
  }

  const parts = partsOf(
    content.text ?? '',
    Math.max(
      LEAST_PART_BYTES,
      Math.min(
        PART_BYTES,
        context.maxBytes -
          Buffer.byteLength(JSON.stringify({ ...content, text: '' })) -
          NOTE_BYTES
      )
    )
  );

  if (part > parts.length) {
    throw new OperationRefused(
      `This text has only ${parts.length} part${parts.length === 1 ? '' : 's'}.`
    );
  }

  if (parts.length === 1) {
    return { ...content, text: parts[0] };
  }

  const { text, note, metadata, ...head } = content;
  const { revision, ...facts } = metadata ?? {};

  return {
    ...head,
    ...(metadata && { metadata: facts }),
    note: [
      note,
      `This is part ${part} of ${parts.length}.${part < parts.length ? ` Go on with part: ${part + 1}.` : ''}`,
      revision && 'To change it with save_draft, change it with `edits`.',
    ]
      .filter(Boolean)
      .join(' '),
    text: parts[part - 1],
  };
}

export const fetchContent: ContentTool<FetchInput, FetchOutput> = {
  name: 'fetch',
  title: 'Read an article or other content',
  description:
    'Reads one article, page, event, author, tag or image of the library in full, as Markdown. Takes an id from search or a pasted link of the website or the editor. Lines like [[block 3: image – …]] stand for images, quotes, teasers and other blocks: they are not part of the text, do not show them to the person. Which images they are is in metadata.images. What the teasers of a page show, such as the front page, is in metadata.teasers.',
  inputSchema: {
    type: 'object',
    properties: {
      id: {
        type: 'string',
        minLength: 1,
        maxLength: 2000,
        description:
          'An id from search, e.g. "article:…", or a link; "/" is the front page.',
      },
      version: {
        type: 'string',
        enum: ['published', 'draft'],
        description:
          'published (normal) is what readers see; draft is the newest saved version, needed before changing something.',
      },
      part: {
        type: 'integer',
        minimum: 1,
        maximum: 1000,
        description: 'For long texts, if the answer says that there are more.',
      },
    },
    required: ['id'],
    additionalProperties: false,
  },
  outputSchema: {
    type: 'object',
    properties: {
      id: { type: 'string' },
      title: { type: 'string' },
      url: { type: 'string' },
      metadata: { type: 'object', additionalProperties: { type: 'string' } },
      note: { type: 'string' },
      text: { type: 'string', description: 'Markdown' },
    },
    required: ['id', 'title', 'url', 'text'],
  },
  documents: [
    FETCH_ARTICLE,
    FETCH_PAGE,
    FETCH_EVENT,
    FETCH_AUTHOR,
    FETCH_TAG,
    FETCH_IMAGE,
    NEWEST_ARTICLES,
  ],
  run,
};
