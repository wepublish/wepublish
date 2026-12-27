import { CanGetImages } from '@wepublish/permissions';
import { OperationRefused } from '../graphql/operation-guard';
import { ToolContext, withoutEmpty } from './content-tool';
import { editorLink } from './links';
import { mainWords } from './words';

export type FoundImage = {
  id: string;
  title?: string | null;
  description?: string | null;
  filename?: string | null;
  source?: string | null;
  width: number;
  height: number;
  tags: string[];
};

const AT_ONCE = 20;
const MOST_TRIES = 3;

export const SEARCH_IMAGES = /* GraphQL */ `
  query SearchImages($filter: ImageFilter, $take: Int!, $skip: Int!) {
    images(filter: $filter, take: $take, skip: $skip) {
      totalCount
      nodes {
        id
        title
        description
        filename
        source
        width
        height
        tags
      }
    }
  }
`;

export const imageTitle = ({
  title,
  description,
  filename,
}: Pick<FoundImage, 'title' | 'description' | 'filename'>) =>
  [title, description, filename]
    .map(text => text?.replace(/\s+/g, ' ').trim())
    .find(Boolean) ?? '(without title)';

const hitOf = (image: FoundImage, context: ToolContext) => {
  const title = imageTitle(image);
  const description = image.description?.replace(/\s+/g, ' ').trim();

  return withoutEmpty({
    id: `image:${image.id}`,
    title,
    url: editorLink('image', image.id, context),
    text: [
      !image.title?.trim() && 'No title',
      description !== title && description,
      image.source?.trim() && `Credit: ${image.source.trim()}`,
      image.tags.length > 0 && `Tags: ${image.tags.join(', ')}`,
      `${image.width} × ${image.height}`,
    ]
      .filter(Boolean)
      .join(' – '),
  });
};

export async function searchImages(
  input: { query: string; page?: number },
  context: ToolContext
) {
  const query = input.query.trim();
  const page = input.page ?? 1;
  const { query: given, ...others } = input;

  if (!context.can(CanGetImages)) {
    throw new OperationRefused(
      'The signed-in person may not see the library of images. Tell them.'
    );
  }

  const find = async (text: string) => {
    const { data } = await context.ask<{
      images: { totalCount: number; nodes: FoundImage[] };
    }>(SEARCH_IMAGES, {
      filter: { ...(text && { text }) },
      take: AT_ONCE,
      skip: (page - 1) * AT_ONCE,
    });

    return data.images;
  };

  let found = await find(query);
  let only: string | undefined;

  if (!found.totalCount && /\s/.test(query)) {
    for (const word of mainWords(query).slice(0, MOST_TRIES)) {
      found = await find(word);

      if (found.totalCount) {
        only = word;
        break;
      }
    }
  }

  const pages = Math.ceil(found.totalCount / AT_ONCE);

  return withoutEmpty({
    results: found.nodes.map(image => hitOf(image, context)),
    total: { image: found.totalCount },
    note: [
      !found.nodes.length &&
        page > 1 &&
        found.totalCount > 0 &&
        `Page ${page} is past the end: all ${found.totalCount} are on ${pages > 1 ? `pages 1 to ${pages}` : 'page 1'}. Do not search further.`,
      !found.totalCount &&
        'There is no image like that in the library. Try one other word at most, then tell the person.',
      only &&
        `No image has all of the words, so these are the ones with "${only}".`,
      found.nodes.length > 0 &&
        context.mayWrite &&
        'To put one into a text with save_draft, write ![caption](image:…) on a line of its own; for teasers send it as `image`.',
    ]
      .filter(Boolean)
      .join(' '),
    next:
      found.totalCount > page * AT_ONCE &&
      `There are more: call search with ${JSON.stringify({ query: given, ...withoutEmpty({ ...others, page: page + 1 }) })}.`,
  });
}
