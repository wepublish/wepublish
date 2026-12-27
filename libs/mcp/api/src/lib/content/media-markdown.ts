import { plainOf } from './rich-text-markdown';

export type MediaBlock = Record<string, Record<string, unknown>>;

export type Found = { block: MediaBlock; lines: number };

const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const IMAGE =
  /^!\[((?:[^\]]|\](?!\())*)\]\(\s*<?(?:(?:image|bild):)?([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}|c[a-z0-9]{24}|(?=[a-z]*\d)[a-z0-9]{16,40})>?(?:\s+"[^"]*")?\s*\)$/i;
const ONLY_A_LINK =
  /^(?:<(https:\/\/[^\s<>]+)>|\[[^\]]*\]\(\s*<?(https:\/\/[^\s<>()]+)>?\s*\)|(https:\/\/[^\s<>]+))$/i;
const QUOTED = /^ {0,3}>[ \t]?(.*)$/;
const DASHED = /^[ \t]*(?:—|–|―|--)/;
const AUTHOR = /^[ \t]*(?:—|–|―|--)(?!-)[ \t]*(\S.{0,199}?)[ \t]*$/;
const AUTHOR_AT_THE_END =
  /^([\s\S]*[.!?…»«"“”›])[ \t]+(?:—|–|―|--)[ \t]+(\S[\s\S]*)$/;
const MAX_LINE = 2000;
const MAX_QUOTE_LINES = 50;
const MAX_QUOTE = 2000;

const EMBEDS: {
  hosts: RegExp;
  path: RegExp;
  build: (...found: string[]) => MediaBlock;
}[] = [
  {
    hosts: /^(?:www\.|m\.)?youtube(?:-nocookie)?\.com$/,
    path: /^\/(?:shorts|embed|live)\/([\w-]{6,20})$/,
    build: videoID => ({ youTubeVideo: { videoID } }),
  },
  {
    hosts: /^youtu\.be$/,
    path: /^\/([\w-]{6,20})$/,
    build: videoID => ({ youTubeVideo: { videoID } }),
  },
  {
    hosts: /^(?:www\.|player\.)?vimeo\.com$/,
    path: /^\/(?:video\/)?(\d+)$/,
    build: videoID => ({ vimeoVideo: { videoID } }),
  },
  {
    hosts: /^(?:www\.)?instagram\.com$/,
    path: /^\/p\/([\w-]+)$/,
    build: postID => ({ instagramPost: { postID } }),
  },
  {
    hosts: /^(?:www\.|mobile\.)?(?:twitter|x)\.com$/,
    path: /^\/(\w+)\/status\/(\d+)$/,
    build: (userID, tweetID) => ({ twitterTweet: { userID, tweetID } }),
  },
  {
    hosts: /^(?:www\.)?tiktok\.com$/,
    path: /^\/@([\w.-]+)\/video\/(\d+)$/,
    build: (userID, videoID) => ({ tikTokVideo: { userID, videoID } }),
  },
  {
    hosts: /^(?:www\.)?facebook\.com$/,
    path: /^\/([^/]+)\/posts\/(\d+)$/,
    build: (userID, postID) => ({ facebookPost: { userID, postID } }),
  },
  {
    hosts: /^(?:www\.)?facebook\.com$/,
    path: /^\/([^/]+)\/videos\/(\d+)$/,
    build: (userID, videoID) => ({ facebookVideo: { userID, videoID } }),
  },
];

const embedOf = (link: string): MediaBlock | undefined => {
  const url = URL.parse(link);

  if (!url) {
    return undefined;
  }

  const host = url.hostname.toLowerCase();
  const path = url.pathname.replace(/\/+$/, '');
  const watched =
    path === '/watch' && EMBEDS[0].hosts.test(host) ?
      url.searchParams.get('v')
    : undefined;

  if (watched && /^[\w-]{6,20}$/.test(watched)) {
    return EMBEDS[0].build(watched);
  }

  for (const { hosts, path: pattern, build } of EMBEDS) {
    const found = hosts.test(host) && path.match(pattern);

    if (found) {
      return build(...found.slice(1));
    }
  }

  return undefined;
};

const quoteFrom = (lines: string[], start: number): Found | undefined => {
  const quoted: string[] = [];

  for (
    let index = start;
    quoted.length <= MAX_QUOTE_LINES &&
    (lines[index]?.length ?? Infinity) <= MAX_LINE;
    index++
  ) {
    const found = lines[index].match(QUOTED);

    if (!found) {
      break;
    }

    quoted.push(found[1]);
  }

  if (
    !quoted.length ||
    quoted.length > MAX_QUOTE_LINES ||
    quoted.join(' ').length > MAX_QUOTE
  ) {
    return undefined;
  }

  const build = (words: string[], author: string, count: number) => {
    const quote = plainOf(words.join(' '));

    return quote && author ?
        { block: { quote: { quote, author: plainOf(author) } }, lines: count }
      : undefined;
  };
  const last = quoted.findLastIndex(line => line.trim());
  const inside =
    last > 0 && !quoted.slice(0, last).some(line => DASHED.test(line)) ?
      quoted[last].match(AUTHOR)?.[1]
    : undefined;

  if (inside) {
    return build(quoted.slice(0, last), inside, quoted.length);
  }

  const below = lines[start + quoted.length];
  const outside =
    below && below.length <= MAX_LINE && DASHED.test(below) ?
      below.match(AUTHOR)?.[1]
    : undefined;

  if (outside) {
    return build(quoted, outside, quoted.length + 1);
  }

  const [, words, author] =
    quoted.join(' ').trim().match(AUTHOR_AT_THE_END) ?? [];

  return author && author.length < 100 && !/[.!?…]$/.test(author) ?
      build([words], author, quoted.length)
    : undefined;
};

export const mediaFrom = (
  lines: string[],
  start: number
): Found | undefined => {
  const line = lines[start];

  if (line.length > MAX_LINE || /^(?: {4}|\t)/.test(line)) {
    return undefined;
  }

  const [, caption, imageID] = line.trim().match(IMAGE) ?? [];

  if (imageID) {
    const words = plainOf(caption);

    return {
      block: {
        image: {
          imageID: UUID.test(imageID) ? imageID.toLowerCase() : imageID,
          ...(words && { caption: words }),
        },
      },
      lines: 1,
    };
  }

  const link = line.trim().match(ONLY_A_LINK)?.slice(1).find(Boolean);
  const embed = link && embedOf(link);

  return embed ? { block: embed, lines: 1 } : quoteFrom(lines, start);
};
