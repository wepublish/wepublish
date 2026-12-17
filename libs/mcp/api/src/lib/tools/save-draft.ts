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
  patchFromMarkdown,
  renderBlocks,
  StoredBlock,
} from '../content/content-markdown';
import { MarkdownRefused } from '../content/rich-text-markdown';
import { OperationRefused } from '../graphql/operation-guard';
import { FETCH_ARTICLE, FETCH_PAGE } from './content-documents';
import { ContentTool, ToolContext, withoutEmpty } from './content-tool';
import { localTime } from './days';
import { applyEdits, Edit } from './edits';
import { Content, readContent, Revision } from './fetch';
import { editorLink, referenceOf } from './links';
import { findAuthor, findTag, FIND_AUTHOR, FIND_TAG } from './people-and-tags';

export type SaveDraftInput = {
  id?: string;
  type?: 'article' | 'page';
  revision?: string;
  title?: string;
  lead?: string;
  pre_title?: string;
  text?: string;
  edits?: Edit[];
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

type Kind = 'article' | 'page';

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
    $authors: [ArticleRevisionAuthorInput!]
    $blockPatch: [BlockPatchInput!]
  ) {
    patchArticle(
      id: $id
      baseRevisionId: $baseRevisionId
      title: $title
      seoTitle: $seoTitle
      lead: $lead
      preTitle: $preTitle
      authors: $authors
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
    $blockPatch: [BlockPatchInput!]
  ) {
    patchPage(
      id: $id
      baseRevisionId: $baseRevisionId
      title: $title
      seoTitle: $seoTitle
      description: $description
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
    $slug: String
    $tagIds: [String!]!
    $blocks: [BlockContentInput!]!
  ) {
    createPage(
      title: $title
      seoTitle: $seoTitle
      description: $description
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

const fromMarkdown = (markdown: string, blocks: StoredBlock[]) => {
  try {
    return patchFromMarkdown(markdown, blocks);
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
  blocks: StoredBlock[]
) => {
  const shortened = withoutTitleLine(text, title);

  if (shortened === text) {
    return text;
  }

  const stored = renderBlocks(blocks);

  return withoutTitleLine(stored, title) === stored ? shortened : text;
};

const withTitleBlock = (text: string, blocks: StoredBlock[]) =>
  blocks[0]?.__typename === 'TitleBlock' && !/\[\[block 0\b/i.test(text) ?
    `[[block 0]]\n\n${text}`
  : text;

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
  { published, pending }: Partial<Pick<Content, 'published' | 'pending'>> = {}
): SaveDraftOutput => {
  const mayPublish = context.can(
    kind === 'article' ? CanPublishArticle : CanPublishPage
  );
  const mutation = kind === 'article' ? 'publishArticle' : 'publishPage';
  const dateOf = (
    revision: Revision | null | undefined,
    isWanted: (date: Date) => boolean
  ) => {
    const date = revision?.publishedAt && new Date(revision.publishedAt);

    return date && isWanted(date) ? date : undefined;
  };
  const onlineSince = dateOf(published, date => date <= context.now);
  const plannedFor = dateOf(pending, date => date > context.now);
  const publishedAt = (plannedFor ?? onlineSince ?? context.now).toISOString();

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
    next: `Saved as a draft; readers do not see it yet. Give the person the link. ${
      mayPublish ?
        `Only if they say so, publish it with graphql_mutate: mutation { ${mutation}(id: "${id}", publishedAt: "${publishedAt}") { id url } }${
          plannedFor ? ' That way it stays planned for that time.'
          : onlineSince ? ' That way it keeps its date.'
          : ''
        }`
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

async function change(
  input: SaveDraftInput & { id: string },
  context: ToolContext
): Promise<SaveDraftOutput> {
  const { text, edits = [], revision: base, authors, tags } = input;
  const { type: kind, ...reference } = referenceOf(input.id, context) ?? {};

  if (kind !== 'article' && kind !== 'page') {
    return refuse(
      'Only articles and pages can be saved here. Send the id from search: article:… or page:….'
    );
  }

  assertMayWrite(kind, context);

  if (kind === 'page') {
    for (const name of ['authors', 'pre_title'] as const) {
      if (input[name] !== undefined) {
        refuse(`A page has no \`${name}\`. Leave it out.`);
      }
    }
  }

  if (tags) {
    refuse(
      `Tags are not part of a draft: they change on the live site at once. If the person wants that, use graphql_mutate with ${kind === 'article' ? 'patchArticle' : 'patchPage'}(id, tagIds).`
    );
  }

  if (text !== undefined && edits.length) {
    refuse('Send either `text` or `edits`, not both.');
  }

  if (text !== undefined && !base) {
    refuse(
      'A whole `text` needs `revision`: read the article with fetch and version: draft, and send its metadata.revision. For small changes send `edits` instead.'
    );
  }

  const content = await readContent(kind, reference, true, context);

  if (!content) {
    return refuse(
      `There is no ${kind} "${input.id.slice(0, 100)}". Find the right id with search.`
    );
  }

  const { id, latest } = content;
  const blocks = latest.blocks ?? [];

  if (base && base !== latest.id) {
    refuse(
      `The newest version is ${latest.id}, not ${base}: somebody saved it in the meantime, or the published version was read. Read it again with fetch and version: draft, and repeat the change.`
    );
  }

  const written =
    text !== undefined ?
      fromMarkdown(
        withTitleBlock(
          withoutNewTitleLine(text, input.title ?? latest.title ?? '', blocks),
          blocks
        ),
        blocks
      )
    : edits.length ?
      fromMarkdown(applyEdits(renderBlocks(blocks), edits), blocks)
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
  const variables = {
    ...others,
    ...(lead !== undefined && {
      [kind === 'article' ? 'lead' : 'description']: lead,
    }),
    ...(authors && {
      authors: (await authorIdsOf(authors, context)).map(authorId => ({
        authorId,
        ...(roles.get(authorId) && { role: roles.get(authorId) }),
      })),
    }),
    ...(!isUnchanged(patch, blocks) && { blockPatch: patch }),
  };

  if (!Object.keys(variables).length) {
    refuse(
      'There is nothing to change: send a different `title`, `lead`, `text`, `edits` or `authors`.'
    );
  }

  const { data } = await context.change<{
    patchArticle?: Saved;
    patchPage?: Saved;
  }>(kind === 'article' ? PATCH_ARTICLE : PATCH_PAGE, {
    id,
    baseRevisionId: latest.id,
    ...variables,
  });

  return answerOf(
    kind,
    (data.patchArticle ?? data.patchPage) as Saved,
    [
      ...notes,
      written.lostLooks > 0 &&
        `${written.lostLooks} changed paragraph${written.lostLooks === 1 ? '' : 's'} lost a colour, an alignment or another look that Markdown does not have: the person should check it in the editor.`,
    ],
    context,
    content
  );
}

const assertMayWrite = (kind: Kind, { can }: ToolContext) => {
  const needed =
    kind === 'article' ?
      [CanPreview, CanGetArticle, CanCreateArticle]
    : [CanPreview, CanGetPage, CanCreatePage];

  if (!needed.every(can)) {
    refuse(`The signed-in person may not change ${kind}s. Tell them.`);
  }
};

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

  assertMayWrite(kind, context);

  const { blockPatch } = fromMarkdown(withoutTitleLine(text, title), []);
  const authorIds = await authorIdsOf(authors, context);
  const tagIds: string[] = [];

  for (const tag of tags) {
    tagIds.push(await findTag(tag, kind, context));
  }

  const slug = await freeSlug(kind, title, context);
  const variables = {
    title,
    seoTitle: title,
    ...given(kind === 'article' ? { lead, preTitle } : { description: lead }),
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
      kind === 'article' &&
        !authorIds.length &&
        'It has no author and no image yet.',
      !slug && 'It has no address (slug) yet; it needs one to be published.',
    ],
    context
  );
}

export const saveDraft: ContentTool<SaveDraftInput, SaveDraftOutput> = {
  name: 'save_draft',
  title: 'Save an article or page as a draft',
  description:
    'Writes a new article or page, or changes one, and saves it as a draft. Readers see nothing of it until it is published. To change some words send `id` and `edits`; everything else stays as it is. Use this instead of graphql_mutate for title, lead, text and authors. Write only what the person told you or what you read here; never invent facts, numbers, names or quotes. What is missing, leave out and tell the person.',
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
          'The whole text as Markdown, without title and lead. For an existing article only if most of it changes: start from fetch with version: draft and keep every line [[block …]] as it is.',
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
        description: 'Changes to single passages of the existing text.',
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
              description: 'What comes in their place, as Markdown.',
            },
          },
          required: ['find', 'replace'],
          additionalProperties: false,
        },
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
        description: 'Tags by name; only for a new one.',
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
