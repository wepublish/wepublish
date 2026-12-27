import {
  CanCreateArticle,
  CanCreatePage,
  CanGetArticle,
  CanGetPage,
  CanPreview,
  CanPublishArticle,
  CanPublishPage,
} from '@wepublish/permissions';
import { slugify } from '@wepublish/utils';
import {
  BlockPatch,
  changedPart,
  conversionTime,
  HowWritten,
  MarkdownPatch,
  patchFromMarkdown,
  renderBlocks,
  StoredBlock,
} from '../content/content-markdown';
import { MarkdownRefused } from '../content/rich-text-markdown';
import { TimeLimit } from '../content/time-limit';
import { OperationRefused } from '../graphql/operation-guard';
import { FETCH_ARTICLE, FETCH_PAGE } from './content-documents';
import { ContentTool, ToolContext, withoutEmpty } from './content-tool';
import { clockTime, localTime } from './days';
import { applyEdits, Edit } from './edits';
import { Content, readContent, Revision } from './fetch';
import { assertImages, FIND_IMAGE, imageIdOf } from './images';
import { editorLink } from './links';
import { findAuthor, findTag, FIND_AUTHOR, FIND_TAG } from './people-and-tags';
import { assertMay, findTarget, Kind } from './target';

export type SaveDraftInput = {
  id?: string;
  type?: 'article' | 'page';
  revision?: string;
  title?: string;
  lead?: string;
  pre_title?: string;
  text?: string;
  edits?: Edit[];
  image?: string;
  authors?: string[];
  tags?: string[];
};

export type SaveDraftOutput = {
  id: string;
  title: string;
  url: string;
  revision: string;
  note?: string;
  next: string;
};

const SLUG_TAKEN = /* GraphQL */ `
  query SlugTaken($slug: String, $isArticle: Boolean!) {
    articleOfSlug: article(slug: $slug) @include(if: $isArticle) {
      id
    }
    pageOfSlug: page(slug: $slug) @skip(if: $isArticle) {
      id
    }
  }
`;

const SAVED_ARTICLE = /* GraphQL */ `
  fragment Saved on Article {
    id
    latest {
      id
      title
    }
  }
`;

const SAVED_PAGE = /* GraphQL */ `
  fragment Saved on Page {
    id
    latest {
      id
      title
    }
  }
`;

const PATCH_ARTICLE = /* GraphQL */ `
  mutation PatchArticle(
    $id: String!
    $baseRevisionId: String!
    $title: String
    $seoTitle: String
    $lead: String
    $preTitle: String
    $imageID: String
    $authors: [ArticleRevisionAuthorInput!]
    $tagIds: [String!]
    $blockPatch: [BlockPatchInput!]
  ) {
    patchArticle(
      id: $id
      baseRevisionId: $baseRevisionId
      title: $title
      seoTitle: $seoTitle
      lead: $lead
      preTitle: $preTitle
      imageID: $imageID
      authors: $authors
      tagIds: $tagIds
      blockPatch: $blockPatch
    ) {
      ...Saved
    }
  }
  ${SAVED_ARTICLE}
`;

const PATCH_PAGE = /* GraphQL */ `
  mutation PatchPage(
    $id: String!
    $baseRevisionId: String!
    $title: String
    $seoTitle: String
    $description: String
    $imageID: String
    $tagIds: [String!]
    $blockPatch: [BlockPatchInput!]
  ) {
    patchPage(
      id: $id
      baseRevisionId: $baseRevisionId
      title: $title
      seoTitle: $seoTitle
      description: $description
      imageID: $imageID
      tagIds: $tagIds
      blockPatch: $blockPatch
    ) {
      ...Saved
    }
  }
  ${SAVED_PAGE}
`;

const CREATE_ARTICLE = /* GraphQL */ `
  mutation CreateArticle(
    $title: String
    $seoTitle: String
    $lead: String
    $preTitle: String
    $imageID: String
    $slug: String
    $authors: [ArticleRevisionAuthorInput!]!
    $tagIds: [String!]!
    $blocks: [BlockContentInput!]!
  ) {
    createArticle(
      title: $title
      seoTitle: $seoTitle
      lead: $lead
      preTitle: $preTitle
      imageID: $imageID
      slug: $slug
      authors: $authors
      tagIds: $tagIds
      blocks: $blocks
      properties: []
      socialMediaAuthorIds: []
      breaking: false
      disableComments: false
      hidden: false
      hideAuthor: false
      shared: false
    ) {
      ...Saved
    }
  }
  ${SAVED_ARTICLE}
`;

const CREATE_PAGE = /* GraphQL */ `
  mutation CreatePage(
    $title: String
    $seoTitle: String
    $description: String
    $imageID: String
    $slug: String
    $tagIds: [String!]!
    $blocks: [BlockContentInput!]!
  ) {
    createPage(
      title: $title
      seoTitle: $seoTitle
      description: $description
      imageID: $imageID
      slug: $slug
      tagIds: $tagIds
      blocks: $blocks
      properties: []
      hidden: false
    ) {
      ...Saved
    }
  }
  ${SAVED_PAGE}
`;

const MAX_SLUGS = 20;
const MAX_TITLE_LINE = 500;

type Saved = { id: string; latest: { id: string; title?: string | null } };

const refuse = (message: string): never => {
  throw new OperationRefused(message);
};

const fromMarkdown = (
  markdown: string,
  blocks: StoredBlock[],
  how?: HowWritten,
  within?: TimeLimit
) => {
  try {
    return patchFromMarkdown(markdown, blocks, how, within);
  } catch (error) {
    if (error instanceof MarkdownRefused) {
      throw new OperationRefused(`${error.message} Nothing was saved.`);
    }

    throw error;
  }
};

const withoutTitleLine = (text: string, title: string) => {
  const [line, ...rest] = text.trimStart().split('\n');
  const heading =
    line.length <= MAX_TITLE_LINE ?
      line.match(/^#{1,2}[ \t]+(.*)$/)?.[1].replace(/[ \t#]+$/, '')
    : undefined;

  return (
      heading && heading.trim().toLowerCase() === title.trim().toLowerCase()
    ) ?
      rest.join('\n')
    : text;
};

const withoutNewTitleLine = (
  text: string,
  title: string,
  blocks: StoredBlock[],
  within: TimeLimit
) => {
  const shortened = withoutTitleLine(text, title);

  if (shortened === text) {
    return text;
  }

  const stored = renderBlocks(blocks, within);

  return withoutTitleLine(stored, title) === stored ? shortened : text;
};

const withTitleBlock = (text: string, blocks: StoredBlock[]) =>
  blocks[0]?.__typename === 'TitleBlock' && !/\[\[block 0\b/i.test(text) ?
    `[[block 0]]\n\n${text}`
  : text;

const BLOCK_LINE = /\[\[block (\d{1,4})(?:[ \t]*:.*?)?\]\](?!\])/gi;
const ONLY_A_BLOCK_LINE = /^\[\[block \d{1,4}(?:[ \t]*:[^\n]*)?\]\]$/i;

const blocksIn = (text: string) =>
  text
    .split(/[\n\r\u2028\u2029]/)
    .flatMap(line => [
      ...line.slice(0, line.lastIndexOf(']]') + 2).matchAll(BLOCK_LINE),
    ])
    .map(([, index]) => Number(index));

const blockLines = (rendered: string) =>
  new Map(
    rendered
      .split('\n')
      .flatMap(line =>
        /^\[\[block \d+:/.test(line) ?
          [[Number(line.match(/\d+/)?.[0]), line] as const]
        : []
      )
  );

const withWholeLines = (text: string, lines: Map<number, string>) =>
  text.replace(
    /\[\[block (\d{1,4})\]\]/gi,
    (short, index) => lines.get(Number(index)) ?? short
  );

const freshIn = (rendered: string, edits: Edit[], within: TimeLimit) => {
  let text = rendered;
  let fresh: [number, number][] = [];

  for (const edit of edits) {
    const after = applyEdits(text, [edit], within);
    const shift = after.length - text.length;
    let [from, to] = changedPart(text, after);
    const others: [number, number][] = [];

    for (const [start, end] of fresh) {
      if (end < from) {
        others.push([start, end]);
      } else if (start > to - shift) {
        others.push([start + shift, end + shift]);
      } else {
        from = Math.min(from, start);
        to = Math.max(to, end + shift);
      }
    }

    fresh = [...others, [from, to]];
    text = after;
  }

  return fresh;
};

const edited = (blocks: StoredBlock[], edits: Edit[], within: TimeLimit) => {
  const rendered = renderBlocks(blocks, within);
  const lines = blockLines(rendered);
  const whole = edits.map(({ find, replace }) => ({
    find: withWholeLines(find, lines),
    replace,
  }));
  const stays = whole.flatMap(({ replace }) => blocksIn(replace));
  const removed = whole.flatMap(({ find, replace }) => {
    const stay = blocksIn(replace);

    return blocksIn(find).filter(index => !stay.includes(index));
  });
  const dropped = whole.flatMap(({ find }) => {
    const [index] = blocksIn(find);

    return (
        ONLY_A_BLOCK_LINE.test(find.trim()) &&
          blocks[index]?.__typename === 'RichTextBlock' &&
          !stays.includes(index)
      ) ?
        [index]
      : [];
  });

  if (removed.some(index => blocks[index]?.__typename === 'TitleBlock')) {
    refuse(
      'The block with the title has to stay: change it with `title`, `lead` and `pre_title`. Nothing was saved.'
    );
  }

  const written = fromMarkdown(
    applyEdits(rendered, whole, within),
    blocks,
    {
      edited: true,
      removed,
      dropped,
      fresh: freshIn(rendered, whole, within),
    },
    within
  );

  return {
    ...written,
    gone: (written.removed ?? []).map(
      index => lines.get(index) ?? `[[block ${index}]]`
    ),
  };
};

const newImagesIn = (patch: BlockPatch[], stored: StoredBlock[] = []) => {
  const known = stored.map(({ imageID }) => imageID);

  return patch
    .flatMap(entry => ('content' in entry ? Object.values(entry.content) : []))
    .map(({ imageID }) => imageID)
    .filter(
      (id): id is string => typeof id === 'string' && !known.includes(id)
    );
};

const isUnchanged = (patch: BlockPatch[], blocks: StoredBlock[]) =>
  patch.length === blocks.length &&
  patch.every((entry, index) => 'keep' in entry && entry.keep === index);

const given = <T extends Record<string, unknown>>(fields: T) =>
  Object.fromEntries(
    Object.entries(fields).filter(([, value]) => value !== undefined)
  ) as Partial<T>;

const authorIdsOf = async (names: string[], context: ToolContext) => {
  const ids: string[] = [];

  for (const name of names) {
    ids.push(await findAuthor(name, context));
  }

  return [...new Set(ids)];
};

const answerOf = (
  kind: Kind,
  { id, latest }: Saved,
  notes: (string | false | undefined)[],
  context: ToolContext,
  {
    pending,
    isOnlyTags,
  }: Pick<Content, 'pending'> & { isOnlyTags?: boolean } = {}
): SaveDraftOutput => {
  const mayPublish = context.can(
    kind === 'article' ? CanPublishArticle : CanPublishPage
  );
  const date = pending?.publishedAt && new Date(pending.publishedAt);
  const plannedFor =
    date && date > context.now && !isOnlyTags ? date : undefined;

  return withoutEmpty({
    id: `${kind}:${id}`,
    title: latest.title?.trim() || '(without title)',
    url: editorLink(kind, id, context),
    revision: latest.id,
    note: [
      plannedFor &&
        `The version planned for ${localTime(plannedFor.toISOString(), context.timeZone)} is the one from before: it goes online without this change unless this draft is published for that time.`,
      ...notes,
    ]
      .filter(Boolean)
      .join(' '),
    next:
      isOnlyTags ?
        'There is nothing to publish for this. Give the person the link.'
      : `Saved as a draft; readers do not see it yet. Give the person the link. ${
          mayPublish ?
            `Only if they say so, call publish with id: "${kind}:${id}"${
              plannedFor ?
                ` and at: "${clockTime(plannedFor, context.timeZone)}": that way it stays planned for that time`
              : ''
            }.`
          : 'This person may not publish: somebody else has to.'
        }`,
  }) as SaveDraftOutput;
};

const withTitles = (
  { title, lead, pre_title: preTitle }: SaveDraftInput,
  revision: Revision,
  patch: BlockPatch[]
) => {
  const blocks = revision.blocks ?? [];
  const wanted = given({ title, lead, preTitle });
  const position = blocks.findIndex(
    ({ __typename }) => __typename === 'TitleBlock'
  );
  const block = blocks[position] as
    | (StoredBlock & Record<keyof typeof wanted, string | null | undefined>)
    | undefined;
  const names = Object.keys(wanted) as (keyof typeof wanted)[];
  const stored = {
    title: revision.title,
    lead: revision.lead ?? revision.description,
    preTitle: revision.preTitle,
  };
  const follows = (name: keyof typeof wanted) =>
    !block ||
    !stored[name]?.trim() ||
    stored[name]?.trim() === block[name]?.trim();
  const changed = names.filter(
    name => follows(name) && (wanted[name] ?? '') !== (stored[name] ?? '')
  );

  return {
    fields: {
      ...Object.fromEntries(changed.map(name => [name, wanted[name]])),
      ...(changed.includes('title') &&
        revision.seoTitle &&
        revision.seoTitle === revision.title && { seoTitle: title }),
    } as Record<string, string>,
    patch:
      block && names.some(name => (block[name] ?? '') !== wanted[name]) ?
        patch.map(entry =>
          'keep' in entry && entry.keep === position ?
            {
              content: {
                title: {
                  disabled: block.disabled,
                  blockStyle: block.blockStyle,
                  blockStyleName: block.blockStyleName,
                  timing: block.timing,
                  preTitle: block.preTitle,
                  title: block.title,
                  lead: block.lead,
                  ...wanted,
                },
              },
            }
          : entry
        )
      : patch,
    notes: names
      .filter(name => !follows(name))
      .map(
        name =>
          `In teasers the ${name === 'preTitle' ? 'pre-title' : name} is a different one ("${stored[name]}"); it was kept.`
      ),
  };
};

const NEEDS = {
  article: [CanPreview, CanGetArticle, CanCreateArticle],
  page: [CanPreview, CanGetPage, CanCreatePage],
};

const moreTags = async (
  kind: Kind,
  names: string[],
  { tags = [], published }: Content,
  context: ToolContext
) => {
  const added = new Map<string, string>();

  for (const name of names) {
    const id = await findTag(name, kind, context);

    if (!tags?.some(tag => tag.id === id)) {
      added.set(id, name.trim());
    }
  }

  return (
    added.size > 0 && {
      tagIds: [
        ...(tags ?? []).flatMap(({ id }) => (id ? [id] : [])),
        ...added.keys(),
      ],
      note: `Added the tag${added.size === 1 ? '' : 's'} ${[...added.values()].join(', ')}. Tags are not part of a draft: ${published ? 'on the website they are visible at once' : 'they are set at once'}.`,
    }
  );
};

async function change(
  input: SaveDraftInput & { id: string },
  context: ToolContext
): Promise<SaveDraftOutput> {
  const { text, edits = [], revision: base, authors, tags } = input;

  if (text !== undefined && edits.length) {
    refuse('Send either `text` or `edits`, not both.');
  }

  if (text !== undefined && !base) {
    refuse(
      'A whole `text` needs `revision`: read the article with fetch and version: draft, and send its metadata.revision. For small changes send `edits` instead.'
    );
  }

  const imageID = input.image?.trim() && imageIdOf(input.image, context);
  const { kind, content } = await findTarget(
    input.id,
    {
      verb: 'change',
      needs: NEEDS,
      read: (kind, reference) => readContent(kind, reference, true, context),
    },
    context
  );

  if (kind === 'page') {
    for (const name of ['authors', 'pre_title'] as const) {
      if (input[name] !== undefined) {
        refuse(`A page has no \`${name}\`. Leave it out.`);
      }
    }
  }

  const { id, latest } = content;
  const blocks = latest.blocks ?? [];

  if (base && base !== latest.id) {
    refuse(
      `The newest version is ${latest.id}, not ${base}: somebody saved it in the meantime, or the published version was read. Read it again with fetch and version: draft, and repeat the change.`
    );
  }

  const within = conversionTime();
  const written: MarkdownPatch & { gone?: string[] } =
    text !== undefined ?
      fromMarkdown(
        withTitleBlock(
          withoutNewTitleLine(
            text,
            input.title ?? latest.title ?? '',
            blocks,
            within
          ),
          blocks
        ),
        blocks,
        undefined,
        within
      )
    : edits.length ? edited(blocks, edits, within)
    : { blockPatch: blocks.map((_, keep) => ({ keep })), lostLooks: 0 };
  const { fields, patch, notes } = withTitles(
    input,
    latest,
    written.blockPatch
  );
  const { lead, ...others } = fields;
  const roles = new Map(
    latest.authors?.map(({ role, author }) => [author.id, role])
  );
  const drafted = {
    ...others,
    ...(lead !== undefined && {
      [kind === 'article' ? 'lead' : 'description']: lead,
    }),
    ...(imageID && { imageID }),
    ...(authors && {
      authors: (await authorIdsOf(authors, context)).map(authorId => ({
        authorId,
        ...(roles.get(authorId) && { role: roles.get(authorId) }),
      })),
    }),
    ...(!isUnchanged(patch, blocks) && { blockPatch: patch }),
  };
  const added =
    !!tags?.length && (await moreTags(kind, tags, content, context));
  const isOnlyTags = !Object.keys(drafted).length;

  if (isOnlyTags && !added) {
    refuse(
      tags?.length ?
        `It has the tag${tags.length === 1 ? '' : 's'} ${tags.join(', ')} already: there is nothing to change. To remove a tag, send the tagIds that stay with graphql_mutate ${kind === 'article' ? 'patchArticle' : 'patchPage'}.`
      : 'There is nothing to change: send a different `title`, `lead`, `text`, `edits`, `image`, `authors` or `tags`.'
    );
  }

  await assertImages(
    [...(imageID ? [imageID] : []), ...newImagesIn(patch, blocks)],
    context
  );

  const { data } = await context.change<{
    patchArticle?: Saved;
    patchPage?: Saved;
  }>(kind === 'article' ? PATCH_ARTICLE : PATCH_PAGE, {
    id,
    baseRevisionId: latest.id,
    ...drafted,
    ...(added && { tagIds: added.tagIds }),
  });

  return answerOf(
    kind,
    (data.patchArticle ?? data.patchPage) as Saved,
    [
      ...notes,
      !!written.gone?.length && `Removed ${written.gone.join(' and ')}.`,
      added && added.note,
      written.lostLooks > 0 &&
        `${written.lostLooks} changed paragraph${written.lostLooks === 1 ? '' : 's'} lost a colour, an alignment or another look that Markdown does not have: the person should check it in the editor.`,
    ],
    context,
    { pending: content.pending, isOnlyTags }
  );
}

const freeSlug = async (kind: Kind, title: string, { ask }: ToolContext) => {
  const slug = slugify(title).slice(0, 100).replace(/-+$/, '');

  if (!slug) {
    return undefined;
  }

  for (let number = 1; number <= MAX_SLUGS; number++) {
    const candidate = number === 1 ? slug : `${slug}-${number}`;
    const { data } = await ask<{
      articleOfSlug?: { id: string } | null;
      pageOfSlug?: { id: string } | null;
    }>(SLUG_TAKEN, { slug: candidate, isArticle: kind === 'article' });

    if (!data.articleOfSlug && !data.pageOfSlug) {
      return candidate;
    }
  }

  return undefined;
};

async function create(
  input: SaveDraftInput,
  context: ToolContext
): Promise<SaveDraftOutput> {
  const { type: kind = 'article', title, lead, pre_title: preTitle } = input;
  const { text, authors = [], tags = [] } = input;

  if (input.revision || input.edits?.length) {
    refuse(
      'To change an article or a page send its `id` as well. Without `id` a new one is created.'
    );
  }

  if (!title?.trim() || !text?.trim()) {
    return refuse('A new article or page needs a `title` and a `text`.');
  }

  if (kind === 'page' && (authors.length || preTitle)) {
    refuse('A page has no `authors` and no `pre_title`. Leave them out.');
  }

  assertMay('change', kind, NEEDS, context);

  const imageID = input.image?.trim() && imageIdOf(input.image, context);
  const { blockPatch } = fromMarkdown(withoutTitleLine(text, title), []);
  const authorIds = await authorIdsOf(authors, context);
  const tagIds: string[] = [];

  for (const tag of tags) {
    tagIds.push(await findTag(tag, kind, context));
  }

  await assertImages(
    [...(imageID ? [imageID] : []), ...newImagesIn(blockPatch)],
    context
  );

  const slug = await freeSlug(kind, title, context);
  const missing = [
    ...(kind === 'article' && !authorIds.length ? ['no author'] : []),
    ...(kind === 'article' && !imageID ? ['no image for teasers'] : []),
  ];
  const variables = {
    title,
    seoTitle: title,
    ...given(kind === 'article' ? { lead, preTitle } : { description: lead }),
    ...(imageID && { imageID }),
    ...(slug && { slug }),
    ...(kind === 'article' && {
      authors: authorIds.map(authorId => ({ authorId })),
    }),
    tagIds: [...new Set(tagIds)],
    blocks: [
      { title: given({ title, lead, preTitle }) },
      ...blockPatch.flatMap(entry =>
        'content' in entry ? [entry.content] : []
      ),
    ],
  };
  const { data } = await context.change<{
    createArticle?: Saved;
    createPage?: Saved;
  }>(kind === 'article' ? CREATE_ARTICLE : CREATE_PAGE, variables);

  return answerOf(
    kind,
    (data.createArticle ?? data.createPage) as Saved,
    [
      missing.length > 0 && `It has ${missing.join(' and ')} yet.`,
      !slug && 'It has no address (slug) yet; it needs one to be published.',
    ],
    context
  );
}

export const saveDraft: ContentTool<SaveDraftInput, SaveDraftOutput> = {
  name: 'save_draft',
  title: 'Save an article or page as a draft',
  description:
    'Writes a new article or page, or changes one, and saves it as a draft. Readers see nothing of it until it is published. To change some words send `id` and `edits`; everything else stays as it is. Use this, not graphql_mutate, for title, lead, text, images, quotes, videos, authors and tags. Write only what the person told you or what you read here; never invent facts, numbers, names or quotes. What is missing, leave out and tell the person. From an article template: read its blocks and tags with graphql_query articleTemplates first, then send its text with the gaps filled in, and its tags. To copy an article or page: graphql_mutate duplicateArticle or duplicatePage. An article that a partner medium offers is taken over with graphql_mutate importPeerArticle, not copied.',
  inputSchema: {
    type: 'object',
    properties: {
      id: {
        type: 'string',
        minLength: 1,
        maxLength: 2000,
        description:
          'The article or page to change, e.g. "article:…". Left out: a new one is created.',
      },
      type: {
        type: 'string',
        enum: ['article', 'page'],
        description: 'For a new one. Left out: article.',
      },
      title: { type: 'string', minLength: 1, maxLength: 1000 },
      lead: { type: 'string', maxLength: 5000 },
      pre_title: {
        type: 'string',
        maxLength: 500,
        description: 'The short line above the title.',
      },
      text: {
        type: 'string',
        maxLength: 200_000,
        description:
          'The whole text as Markdown, without title and lead. On lines of their own, with an empty line around them: an image from the library as ![caption](image:…); a quote as > words, then — name on the next line; a video or post as its link. For an existing article only if most of it changes: start from fetch with version: draft and keep every line [[block …]] as it is.',
      },
      revision: {
        type: 'string',
        maxLength: 100,
        description:
          'With `text` for an existing article: metadata.revision from fetch.',
      },
      edits: {
        type: 'array',
        maxItems: 50,
        description:
          'Changes to single passages of the existing text. To add something, find the sentence before it and repeat it in `replace`. To remove a block, find its whole line [[block …]] and leave `replace` empty.',
        items: {
          type: 'object',
          properties: {
            find: {
              type: 'string',
              maxLength: 20_000,
              description:
                'The words as they are now, copied from fetch; they must be there only once.',
            },
            replace: {
              type: 'string',
              maxLength: 50_000,
              description:
                'What comes in their place, as Markdown, also an image, a quote or a video as in `text`.',
            },
          },
          required: ['find', 'replace'],
          additionalProperties: false,
        },
      },
      image: {
        type: 'string',
        maxLength: 2000,
        description:
          'The image for teasers and shares, as image:… from search or upload_image. It does not appear in the text: put it there too if it should.',
      },
      authors: {
        type: 'array',
        maxItems: 20,
        items: { type: 'string', maxLength: 200 },
        description: 'All authors, by name.',
      },
      tags: {
        type: 'array',
        maxItems: 50,
        items: { type: 'string', maxLength: 200 },
        description:
          'Tags by name. They are added to those it has; on one that is online readers see them at once. To remove one use graphql_mutate.',
      },
    },
    additionalProperties: false,
  },
  outputSchema: {
    type: 'object',
    properties: {
      id: { type: 'string' },
      title: { type: 'string' },
      url: { type: 'string', description: 'The draft in the editor.' },
      revision: { type: 'string' },
      note: { type: 'string' },
      next: { type: 'string' },
    },
    required: ['id', 'title', 'url', 'revision', 'next'],
  },
  documents: [
    FETCH_ARTICLE,
    FETCH_PAGE,
    FIND_AUTHOR,
    FIND_TAG,
    FIND_IMAGE,
    SLUG_TAKEN,
    PATCH_ARTICLE,
    PATCH_PAGE,
    CREATE_ARTICLE,
    CREATE_PAGE,
  ],
  run: (input, context) =>
    input.id === undefined ?
      create(input, context)
    : change({ ...input, id: input.id }, context),
};
