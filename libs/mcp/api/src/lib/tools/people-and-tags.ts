import { OperationRefused } from '../graphql/operation-guard';
import { ToolContext } from './content-tool';
import { ContentType, referenceOf } from './links';

const CANDIDATES = 10;

export const FIND_AUTHOR = /* GraphQL */ `
  query FindAuthor($filter: AuthorFilter) {
    authors(filter: $filter, sort: Name, order: Ascending, take: 100) {
      totalCount
      nodes {
        id
        name
        slug
        peerId
        peer {
          name
        }
      }
    }
  }
`;

export const FIND_TAG = /* GraphQL */ `
  query FindTag($filter: TagFilter) {
    tags(filter: $filter, sort: Tag, order: Ascending, take: 100) {
      totalCount
      nodes {
        id
        tag
      }
    }
  }
`;

type Candidate = {
  id: string;
  name: string;
  slug?: string | null;
  peerId?: string | null;
  peer?: { name: string } | null;
};

const nameOf = ({ name }: Candidate) => name.trim().toLowerCase();

const isOneName = (candidates: Candidate[]) =>
  new Set(candidates.map(nameOf)).size === 1;

const fitting = (text: string, nodes: Candidate[]) => {
  const same = nodes.filter(node => nameOf(node) === text.toLowerCase());

  return same.length ? same : nodes;
};

const preferOwn = (candidates: Candidate[]) => {
  const own = candidates.filter(({ peerId }) => !peerId);

  return own.length === 1 && isOneName(candidates) ? own : candidates;
};

const labelOf = (
  kind: 'author' | 'tag',
  { id, name, slug, peerId, peer }: Candidate
) =>
  `${name} (${[
    peerId && (peer?.name ? `partner: ${peer.name}` : 'partner'),
    slug && `slug ${slug}`,
    `${kind}:${id}`,
  ]
    .filter(Boolean)
    .join(', ')})`;

const listOf = (kind: 'author' | 'tag', candidates: Candidate[]) =>
  `${candidates
    .slice(0, CANDIDATES)
    .map(candidate => labelOf(kind, candidate))
    .join(', ')}${candidates.length > CANDIDATES ? ' and more' : ''}`;

const pick = (
  kind: 'author' | 'tag',
  text: string,
  id: string | undefined,
  nodes: Candidate[]
) => {
  const [only, ...others] = preferOwn(fitting(text, nodes));

  if (only && !others.length) {
    return only.id;
  }

  if (!only && id) {
    return id;
  }

  throw new OperationRefused(
    only ?
      `Several ${kind}s fit "${text}": ${listOf(kind, [only, ...others])}. Send the full name or the ${kind}:<id> from the brackets.`
    : `There is no ${kind} called "${text}". Try only a part of the name, or look with search and type: ${kind}.`
  );
};

const wordsOf = (
  value: string,
  kind: 'author' | 'tag',
  context: ToolContext
) => {
  const text = value.trim();
  const { type, id, slug, name } = referenceOf(text, context) ?? {};
  const isLink = /^(https?:\/\/|\/)/i.test(text);

  return {
    id: !type || type === kind ? id : undefined,
    text:
      type === kind && isLink ? (name ?? slug?.replace(/-/g, ' ') ?? text)
      : type === kind ? (name ?? slug ?? id ?? text)
      : text,
  };
};

const authorsLike = async (value: string, context: ToolContext) => {
  const { id, text } = wordsOf(value, 'author', context);
  const { data } = await context.ask<{
    authors: { nodes: Candidate[] };
  }>(FIND_AUTHOR, { filter: { name: text } });

  return { id, text, nodes: data.authors.nodes };
};

export async function findAuthor(value: string, context: ToolContext) {
  const { id, text, nodes } = await authorsLike(value, context);

  return pick('author', text, id, nodes);
}

export async function findAuthors(
  value: string,
  context: ToolContext
): Promise<{ ids: string[]; note?: string }> {
  const { id, text, nodes } = await authorsLike(value, context);
  const namesakes = fitting(text, nodes);

  if (namesakes.length > 1 && isOneName(namesakes)) {
    return {
      ids: namesakes.map(({ id }) => id),
      note: `Several authors are called "${namesakes[0].name.trim()}", articles by all of them are listed: ${listOf('author', namesakes)}. For only one of them, send author: "author:<id>" from the brackets.`,
    };
  }

  return { ids: [pick('author', text, id, nodes)] };
}

const TAG_TYPES: Partial<Record<ContentType, string>> = {
  article: 'Article',
  page: 'Page',
  event: 'Event',
};

export async function findTag(
  value: string,
  of: ContentType,
  context: ToolContext
) {
  const { id, text } = wordsOf(value, 'tag', context);
  const { data } = await context.ask<{
    tags: { nodes: { id: string; tag?: string | null }[] };
  }>(FIND_TAG, { filter: { tag: text, type: TAG_TYPES[of] } });

  return pick(
    'tag',
    text,
    id,
    data.tags.nodes.map(({ id, tag }) => ({ id, name: tag ?? '' }))
  );
}
