import { markdownLink, Urls, websiteLink } from './links';

type Target = {
  id: string;
  url?: string | null;
  name?: string | null;
  published?: { title?: string | null } | null;
} | null;

type Teaser = {
  __typename: string;
  title?: string | null;
  contentUrl?: string | null;
  article?: Target;
  page?: Target;
  event?: Target;
} | null;

type TeaserHolder = {
  teasers?: Teaser[];
  flexTeasers?: { teaser?: Teaser }[];
};

export type TeaserBlock = TeaserHolder & {
  __typename: string;
  blocks?: { block?: TeaserHolder | null }[];
};

const MOST_TEASERS = 60;

const teasersIn = ({ teasers = [], flexTeasers = [] }: TeaserHolder) => [
  ...teasers,
  ...flexTeasers.map(({ teaser }) => teaser),
];

const lineOf = (teaser: Teaser | undefined, urls: Urls) => {
  const { title, contentUrl, article, page, event } = teaser ?? {};
  const [type, target] =
    article ? (['article', article] as const)
    : page ? (['page', page] as const)
    : event ? (['event', event] as const)
    : [];
  const own = title?.trim();

  if (!target) {
    return own && `- ${markdownLink(own, websiteLink(contentUrl, urls))}`;
  }

  const name = own || target.name || target.published?.title;
  const url =
    target.published || type === 'event' ?
      websiteLink(target.url, urls)
    : undefined;

  return `- ${name ? markdownLink(name, url) : '(not published)'} (${type}:${target.id})`;
};

export const teasersOf = (blocks: TeaserBlock[] = [], urls: Urls) => {
  const shown = blocks.map(block =>
    [block, ...(block.blocks ?? []).map(({ block }) => block ?? {})]
      .flatMap(teasersIn)
      .map(teaser => lineOf(teaser, urls))
      .filter(Boolean)
  );
  const total = shown.flat().length;
  let left = MOST_TEASERS;

  return [
    ...shown.flatMap((lines, index) => {
      const taken = lines.slice(0, left);
      left -= taken.length;

      return taken.length ? [`block ${index}:`, ...taken] : [];
    }),
    ...(total > MOST_TEASERS ? [`… and ${total - MOST_TEASERS} more`] : []),
  ].join('\n');
};
