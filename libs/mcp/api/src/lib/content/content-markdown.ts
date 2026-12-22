import { createHash } from 'node:crypto';
import {
  canonical,
  isEmpty,
  joinNodes,
  MarkdownRefused,
  markdownOf,
  nodesOf,
  plainText,
  RichTextMark,
  RichTextNode,
  topBlocks,
} from './rich-text-markdown';
import { Found, MediaBlock, mediaFrom } from './media-markdown';
import {
  eachInTime,
  NoTimeLeft,
  TimeLimit,
  timeLimit,
  TookTooLong,
} from './time-limit';

type RichText = { type?: string; content?: RichTextNode[] } | null | undefined;

export type StoredBlock = {
  __typename: string;
  disabled?: boolean | null;
  blockStyle?: string | null;
  blockStyleName?: string | null;
  timing?: Record<string, unknown> | null;
  richText?: RichText;
  [field: string]: unknown;
};

export type BlockPatch =
  { keep: number } | { content: Record<string, Record<string, unknown>> };

export type MarkdownPatch = {
  blockPatch: BlockPatch[];
  lostLooks: number;
  removed?: number[];
};

type Part = {
  index: number;
  block: number;
  node: number;
  stored: RichTextNode;
  markdown: string | null;
  empty: boolean;
};

const PLACEHOLDER =
  /^\[\[block (\d{1,4})(?:\.(\d{1,5}))?[ \t]*(?::(.*))?\]\]$/i;
const MEDIA_START = /^ {0,3}[!>[<h]/i;

const CONVERSION_TIME = 1000;
const TIME_PER_PARAGRAPH = 250;
const KEPT_RENDERINGS = 20;
const PARAGRAPHS_WORTH_KEEPING = 50;

export const conversionTime = () => timeLimit(CONVERSION_TIME);

const KINDS: Record<string, string> = {
  TitleBlock: 'title',
  QuoteBlock: 'quote',
  ListicleBlock: 'listicle',
  HTMLBlock: 'HTML',
  ImageBlock: 'image',
  ImageGalleryBlock: 'image gallery',
  BreakBlock: 'break',
  EventBlock: 'events',
  CommentBlock: 'comments',
  PollBlock: 'poll',
  CrowdfundingBlock: 'crowdfunding',
  IFrameBlock: 'embed',
  YouTubeVideoBlock: 'YouTube video',
  SubscribeBlock: 'subscribe form',
  TeaserGridBlock: 'teasers',
  TeaserGridFlexBlock: 'teasers',
  TeaserListBlock: 'teasers',
  TeaserSlotsBlock: 'teasers',
  FlexBlock: 'columns',
  BlockTemplateBlock: 'template',
  UnknownBlock: 'unknown',
};

const kindOf = (typename: string) =>
  KINDS[typename] ??
  typename
    .replace(/Block$/, '')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .toLowerCase();

const isText = ({ __typename }: StoredBlock) => __typename === 'RichTextBlock';

const nodesIn = (richText: RichText) => richText?.content ?? [];

const textIn = (richText: unknown) =>
  nodesIn(richText as RichText).map(plainText);

const list = (value: unknown) =>
  (Array.isArray(value) ? value : []).filter(Boolean) as Record<
    string,
    unknown
  >[];

const wordsOf = (block: StoredBlock): unknown[] => {
  const field = (name: string) => block[name];
  const of = (name: string, key: string) =>
    (field(name) as Record<string, unknown> | null | undefined)?.[key];

  switch (block.__typename) {
    case 'RichTextBlock':
      return textIn(block.richText);
    case 'TitleBlock':
      return [field('preTitle'), field('title'), field('lead')];
    case 'QuoteBlock':
      return [field('quote'), field('author')];
    case 'ListicleBlock':
      return list(field('items')).flatMap(({ title, richText }) => [
        title,
        ...textIn(richText),
      ]);
    case 'ImageBlock':
      return [field('caption')];
    case 'ImageGalleryBlock':
      return list(field('images')).map(({ caption }) => caption);
    case 'BreakBlock':
      return [
        field('text'),
        ...textIn(block.richText),
        field('linkText'),
        field('linkURL'),
      ];
    case 'EventBlock':
      return list(field('events')).map(({ name }) => name);
    case 'PollBlock':
      return [of('poll', 'question')];
    case 'CrowdfundingBlock':
      return [of('crowdfunding', 'name')];
    case 'IFrameBlock':
      return [field('title'), field('url')];
    case 'FlexBlock':
      return list(field('blocks')).flatMap(({ block }) =>
        block ? wordsOf(block as StoredBlock) : []
      );
    case 'BlockTemplateBlock':
      return [of('template', 'name')];
    default:
      return [
        field('title'),
        field('videoID'),
        field('postID'),
        field('tweetID'),
      ];
  }
};

const label = (words: unknown[]) =>
  words
    .filter(word => typeof word === 'string' && word.trim())
    .map(word =>
      (word as string)
        .replace(/\s+/g, ' ')
        .replace(/\](?=\])/g, '] ')
        .replace(/\[(?=\[)/g, '[ ')
        .trim()
    )
    .join(' – ');

const isPlain = ({
  disabled,
  timing,
  blockStyle,
  blockStyleName,
}: StoredBlock) => !disabled && !timing && !blockStyle && !blockStyleName;

const hasText = ({ richText }: StoredBlock) =>
  nodesIn(richText).some(node => !isEmpty(node));

const describe = (block: StoredBlock) => {
  const state = [
    ...(block.disabled ? ['hidden'] : []),
    ...(block.timing ? ['timed'] : []),
    ...(isText(block) && (block.blockStyleName || block.blockStyle) ?
      [`style ${block.blockStyleName || block.blockStyle}`]
    : []),
  ];
  const kind =
    !isText(block) ? kindOf(block.__typename)
    : hasText(block) ? 'text'
    : 'empty text';

  return [
    [kind, ...state].map(part => label([part])).join(', '),
    ...(isText(block) ? [] : [label(wordsOf(block))]),
  ]
    .filter(Boolean)
    .join(' – ');
};

const lineOf = (position: string | number, description: string) =>
  `[[block ${position}: ${description}]]`;

type Rendering = { markdown: (string | null)[]; text: string };

const renderings = new Map<string, Rendering>();

const keyOf = (blocks: StoredBlock[]) =>
  createHash('sha256').update(JSON.stringify(blocks)).digest('base64');

const keep = (key: string, rendering: Rendering) => {
  renderings.delete(key);
  renderings.set(key, rendering);

  if (renderings.size > KEPT_RENDERINGS) {
    renderings.delete(renderings.keys().next().value as string);
  }
};

const renderingOf = (blocks: StoredBlock[], within: TimeLimit) => {
  const nodes = blocks.flatMap((stored, block) =>
    isText(stored) ?
      nodesIn(stored.richText).map((node, index) => ({
        block,
        node: index,
        stored: node,
      }))
    : []
  );
  const key = keyOf(blocks);
  const kept = renderings.get(key);
  const written: (string | null | TookTooLong)[] =
    kept?.markdown ??
    eachInTime(
      within,
      nodes,
      ({ stored }) => markdownOf(stored),
      TIME_PER_PARAGRAPH
    );
  const markdown = written.map(one =>
    one instanceof TookTooLong ? null : one
  );
  const parts: Part[] = nodes.map((node, index) => ({
    ...node,
    index,
    markdown: markdown[index],
    empty: isEmpty(node.stored),
  }));
  const text = kept?.text ?? textOf(blocks, parts);
  const late = written.filter(one => one instanceof TookTooLong);
  const isWorth = nodes.length >= PARAGRAPHS_WORTH_KEEPING || late.length > 0;

  if (kept || (isWorth && !late.some(one => one instanceof NoTimeLeft))) {
    keep(key, kept ?? { markdown, text });
  }

  return { parts, text };
};

const lineOfPart = ({ block, node, stored }: Part) =>
  lineOf(`${block}.${node}`, label([kindOf(stored.type), plainText(stored)]));

const needsLine = (blocks: StoredBlock[], index: number) =>
  !isText(blocks[index]) ||
  !isPlain(blocks[index]) ||
  !hasText(blocks[index]) ||
  (index > 0 && isText(blocks[index - 1]));

const mustKeepLine = (blocks: StoredBlock[], index: number) => {
  const [before, block] = [blocks[index - 1], blocks[index]];

  return (
    !isText(block) ||
    !isPlain(block) ||
    !hasText(block) ||
    (!!before && isText(before) && hasText(before) && !isPlain(before))
  );
};

export function renderBlocks(
  blocks: StoredBlock[],
  within = conversionTime()
): string {
  return renderingOf(blocks, within).text;
}

function textOf(blocks: StoredBlock[], parts: Part[]): string {
  return blocks
    .flatMap((block, index) => {
      const written = parts.filter(part => part.block === index && !part.empty);
      const text = joinNodes(
        written.map(({ markdown, stored }) =>
          markdown === null ? { type: 'paragraph' } : stored
        ),
        written.map(part => part.markdown ?? lineOfPart(part))
      );

      return [
        ...(needsLine(blocks, index) ? [lineOf(index, describe(block))] : []),
        ...(text ? [text] : []),
      ];
    })
    .join('\n\n');
}

const letters = (text: string) =>
  text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

const CUT = /…|\.\.\./;

const isSameLabel = (given: string | undefined, line: string) => {
  const actual = letters(line.replace(/^\[\[block [\d.]+:/, ''));

  if (!given) {
    return true;
  }

  const [first, ...others] = given.split(CUT).map(letters);
  const last = others.pop();

  if (last === undefined) {
    return first === actual;
  }

  let at = first.length;

  for (const piece of others) {
    const found = actual.indexOf(piece, at);

    if (found === -1) {
      return false;
    }

    at = found + piece.length;
  }

  return (
    actual.startsWith(first) &&
    actual.endsWith(last) &&
    actual.length - last.length >= at
  );
};

const addTo = <K, V>(lists: Map<K, V[]>, key: K, value: V) => {
  const list = lists.get(key);

  if (list) {
    list.push(value);
  } else {
    lists.set(key, [value]);
  }
};

const isAlignable = ({ type }: RichTextNode) =>
  ['paragraph', 'heading'].includes(type);

const hasLooks = (node: RichTextNode, kept: Set<unknown>): boolean => {
  const { attrs = {}, marks = [], content = [] } = node;
  const visible = canonical({ ...node, content: undefined }).attrs ?? {};

  return (
    Object.entries(attrs).some(
      ([name, value]) =>
        value != null &&
        name !== 'id' &&
        name !== 'type' &&
        !(name in visible) &&
        !(name === 'textAlign' && kept.has(node)) &&
        !(['colspan', 'rowspan', 'start'].includes(name) && value === 1)
    ) ||
    marks.some(
      mark =>
        mark.type === 'textStyle' ||
        (mark.type === 'link' && !!mark.attrs?.['variant'] && !kept.has(mark))
    ) ||
    content.some(inner => hasLooks(inner, kept))
  );
};

type Link = { href: unknown; marks: RichTextMark[] };

const linksIn = (node: RichTextNode): Link[] => {
  const links: Link[] = [];

  const walk = ({ content = [] }: RichTextNode) => {
    let open: Link | null = null;

    for (const inner of content) {
      const mark = inner.marks?.find(({ type }) => type === 'link');
      const href = mark?.attrs?.['href'];

      if (!mark) {
        open = null;
      } else if (open?.href === href) {
        open?.marks.push(mark);
      } else {
        open = { href, marks: [mark] };
        links.push(open);
      }

      walk(inner);
    }
  };

  walk(node);

  return links;
};

const forEditor = (node: RichTextNode): RichTextNode => {
  const { type, content } = node;

  if (!content && type !== 'blockquote') {
    return node;
  }

  const inner = (content ?? []).map(forEditor);
  const [first, ...others] = inner;

  if (type === 'listItem' && first?.type === 'heading') {
    const { content } = first;

    return {
      ...node,
      content: [{ type: 'paragraph', ...(content && { content }) }, ...others],
    };
  }

  return {
    ...node,
    content:
      (
        (type === 'listItem' && first?.type !== 'paragraph') ||
        (type === 'blockquote' && !first)
      ) ?
        [{ type: 'paragraph' }, ...inner]
      : inner,
  };
};

const LOOK = ['disabled', 'blockStyle', 'blockStyleName', 'timing'] as const;

const fieldsOf = (block: StoredBlock, names: readonly string[]) =>
  Object.fromEntries(
    names.filter(name => name in block).map(name => [name, block[name]])
  );

const withOtherWords = (
  block: StoredBlock,
  given: string
): MediaBlock | undefined => {
  const [head] = describe(block).split(' – ', 1);
  const words = given
    .slice(head.length)
    .match(/^\s*[–—:-]\s*(.*)$/)?.[1]
    .trim();

  if (!given.toLowerCase().startsWith(head.toLowerCase()) || !words) {
    return undefined;
  }

  if (block.__typename === 'ImageBlock' && block['imageID']) {
    return {
      image: {
        ...fieldsOf(block, [...LOOK, 'imageID', 'linkUrl']),
        caption: words,
      },
    };
  }

  if (block.__typename !== 'QuoteBlock') {
    return undefined;
  }

  const [quote, author] = [label([block['quote']]), label([block['author']])];
  const changed =
    author && words.endsWith(` – ${author}`) ?
      { quote: words.slice(0, -` – ${author}`.length) }
    : quote && words.startsWith(`${quote} – `) ?
      { author: words.slice(`${quote} – `.length) }
    : !author && !words.includes(' – ') ? { quote: words }
    : undefined;

  return (
    changed && {
      quote: {
        ...fieldsOf(block, [...LOOK, 'imageID', 'quote', 'author']),
        ...changed,
      },
    }
  );
};

type Item = { node: RichTextNode; part?: Part };
type Segment = { base: number | null; home: number | null; items: Item[] };

export type HowWritten = {
  edited?: boolean;
  removed?: number[];
  dropped?: number[];
  fresh?: [number, number][];
};

export const changedPart = (
  before: string,
  after: string
): [number, number] => {
  const most = Math.min(before.length, after.length);
  let start = 0;
  let end = 0;

  while (start < most && before[start] === after[start]) {
    start++;
  }

  while (
    end < most - start &&
    before[before.length - 1 - end] === after[after.length - 1 - end]
  ) {
    end++;
  }

  return [start, after.length - end];
};

type Shape = { type: string; start: number; lines: number };

const newlinesIn = (text: string) => {
  let count = 0;

  for (
    let at = text.indexOf('\n');
    at !== -1;
    at = text.indexOf('\n', at + 1)
  ) {
    count++;
  }

  return count;
};

const mediaIn = (lines: string[], within: TimeLimit) => {
  const starts = lines.flatMap((line, index) =>
    MEDIA_START.test(line) && !PLACEHOLDER.test(line.trim()) ? [index] : []
  );
  const found = eachInTime(within, starts, start => mediaFrom(lines, start));
  const late = found.find(one => one instanceof TookTooLong);

  if (late) {
    throw late;
  }

  return new Map(
    starts.map((start, index) => [start, found[index] as Found | undefined])
  );
};

const shapesOf = (lines: string[], within: TimeLimit) => {
  const shapes = new Array<Shape | undefined>(lines.length);

  for (let first = 0; first < lines.length;) {
    let end = first;

    while (end < lines.length && !PLACEHOLDER.test(lines[end].trim())) {
      end++;
    }

    if (lines.slice(first, end).some(line => MEDIA_START.test(line))) {
      const text = lines.slice(first, end).join('\n');
      let offset = 0;
      let line = first;

      for (const { type, raw } of within(() => topBlocks(text))) {
        const at = text.indexOf(raw, offset);

        if (at === -1 || !raw) {
          break;
        }

        line += newlinesIn(text.slice(offset, at));

        let last = raw.length;

        while (last && raw[last - 1] === '\n') {
          last--;
        }

        const shape = {
          type,
          start: line,
          lines: newlinesIn(raw.slice(0, last)) + 1,
        };

        if (type !== 'space') {
          shapes.fill(shape, line, line + shape.lines);
        }

        line += newlinesIn(raw);
        offset = at + raw.length;
      }
    }

    first = end + 1;
  }

  return shapes;
};

export function patchFromMarkdown(
  markdown: string,
  blocks: StoredBlock[],
  how: HowWritten = {},
  within = conversionTime()
): MarkdownPatch {
  try {
    return convert(markdown, blocks, how, within);
  } catch (error) {
    if (error instanceof TookTooLong) {
      throw new MarkdownRefused(
        'The text takes too long to convert. Send less of it at once, in plain Markdown.'
      );
    }

    throw error;
  }
}

function convert(
  markdown: string,
  blocks: StoredBlock[],
  { edited = false, removed = [], dropped = [], fresh }: HowWritten,
  within: TimeLimit
): MarkdownPatch {
  const { parts, text: storedText } = renderingOf(blocks, within);
  const partsIn = blocks.map((): Part[] => []);
  const waiting = new Map<string, Part[]>();
  const used = new Set<Part>();
  const named = new Set<string>();
  const result: (Segment | number | { content: MediaBlock })[] = [];
  let segment: Segment | null = null;
  let lines: string[] = [];
  let lastBlock = -1;
  let lastPart = -1;

  for (const part of parts) {
    partsIn[part.block].push(part);

    if (!part.empty && part.markdown !== null) {
      addTo(waiting, part.markdown, part);
    }
  }

  const openSegment = (): Segment => {
    if (!segment) {
      const home = lastBlock + 1;

      segment = {
        base: null,
        home: blocks[home] && !needsLine(blocks, home) ? home : null,
        items: [],
      };
      result.push(segment);
    }

    return segment;
  };

  const put = (items: Item[], part: Part) => {
    used.add(part);
    items.push({ node: part.stored, part });
  };

  const take = ({ items }: Segment, part: Part) => {
    const siblings = partsIn[part.block];
    const before = siblings.slice(0, part.node);

    if (!items.length && before.every(({ empty }) => empty)) {
      before.forEach(empty => put(items, empty));
    }

    put(items, part);
    lastPart = part.index;

    for (let next = part.node + 1; siblings[next]?.empty; next++) {
      put(items, siblings[next]);
    }
  };

  const storedAs = (written: string | null) => {
    const same = written === null ? undefined : waiting.get(written);

    if (!same?.length) {
      return undefined;
    }

    const next = same.findIndex(({ index }) => index > lastPart);

    return same.splice(Math.max(next, 0), 1)[0];
  };

  const flush = () => {
    const text = lines.join('\n');
    lines = [];

    if (!text.trim()) {
      return;
    }

    const read = within(() =>
      nodesOf(text)
        .filter(node => !isEmpty(node))
        .map(node => ({ node, written: markdownOf(node) }))
    );

    for (const { node, written } of read) {
      const stored = storedAs(written);

      if (stored && dropped.includes(stored.block)) {
        used.add(stored);
      } else if (stored) {
        take(openSegment(), stored);
      } else {
        openSegment().items.push({ node: forEditor(node) });
      }
    }
  };

  const isStored = (text: string) =>
    within(() =>
      nodesOf(text).every(node => {
        const written = markdownOf(node);

        return written !== null && !!waiting.get(written)?.length;
      })
    );

  const written = markdown.split(/\r?\n/);
  const media = mediaIn(written, within);
  const starts: number[] = [];
  let shapes: (Shape | undefined)[] | undefined;
  let newParts = fresh;

  for (let at = 0, index = 0; index < written.length; index++) {
    const { length } = written[index];

    starts.push(at);
    at += length + (markdown[at + length] === '\r' ? 2 : 1);
  }

  const isFresh = (first: number, count: number) => {
    newParts ??=
      blocks.length ?
        [changedPart(storedText, markdown)]
      : [[0, markdown.length]];

    const [head, tail] = [written[first], written[first + count - 1]];
    const from = starts[first] + head.length - head.trimStart().length;
    const to = starts[first + count - 1] + tail.trimEnd().length;

    return newParts.some(([start, end]) => start <= from && to <= end);
  };

  const fits = (start: number, { block, lines }: Found, source: string) => {
    shapes ??= shapesOf(written, within);

    const shape = shapes[start];

    if ('image' in block) {
      return shape?.type === 'paragraph';
    }

    return (
      shape?.start === start &&
      shape.lines === lines &&
      shape.type === ('quote' in block ? 'blockquote' : 'paragraph') &&
      isFresh(start, lines) &&
      !isStored(source)
    );
  };

  for (let start = 0; start < written.length; start++) {
    const line = written[start];
    const [, position, inner, given] = line.trim().match(PLACEHOLDER) ?? [];

    if (!position) {
      const found = media.get(start);
      const source =
        found && written.slice(start, start + found.lines).join('\n');

      if (found && source && fits(start, found, source)) {
        flush();

        const around: Segment | null = segment;

        result.push({ content: found.block });
        segment = null;
        start += found.lines - 1;

        if (around?.base != null) {
          segment = { base: around.base, home: around.base, items: [] };
          result.push(segment);
        }
      } else {
        lines.push(line);
      }

      continue;
    }

    flush();

    const index = Number(position);
    const block = blocks[index];
    const name = inner ? `${index}.${Number(inner)}` : `${index}`;
    const part = inner ? partsIn[index]?.[Number(inner)] : undefined;

    if (!block || (inner && part?.markdown !== null)) {
      throw new MarkdownRefused(
        `There is no block ${name}. Read the text again with fetch and keep the lines [[block …]] it has.`
      );
    }

    if (named.has(name)) {
      throw new MarkdownRefused(
        `block ${name} is there twice. Each line [[block …]] may be in the text only once.`
      );
    }

    if (part && dropped.includes(index)) {
      used.add(part);
      continue;
    }

    const expected = part ? lineOfPart(part) : lineOf(index, describe(block));
    const isCut = CUT.test(given ?? '');
    const isSame =
      isSameLabel(given?.trim(), expected) &&
      !(edited && !part && given && !isCut && line.trim() !== expected);
    const changed =
      isSame || part || isCut ?
        undefined
      : withOtherWords(block, given?.trim() ?? '');

    if (!isSame && isCut) {
      throw new MarkdownRefused(
        `The line ${line.trim()} was shortened with … and does not fit block ${name}. Send it as [[block ${name}]] to keep the block, or write the whole new caption or quote without ….`
      );
    }

    if (!isSame && !changed) {
      throw new MarkdownRefused(
        `What is inside ${expected} cannot be changed here. Send the line as [[block ${name}]]; a title or lead is changed with \`title\` and \`lead\`, other blocks in the editor. Only the caption of an image, and either the words or the source of a quote, can be changed within the line.`
      );
    }

    named.add(name);

    if (part) {
      take(openSegment(), part);
      continue;
    }

    lastBlock = index;
    lastPart = parts.findLastIndex(({ block }) => block < index);

    if (isText(block) && hasText(block)) {
      segment = { base: index, home: index, items: [] };
      result.push(segment);
    } else {
      segment = null;
      result.push(changed ? { content: changed } : index);
    }
  }

  flush();

  const missing = [
    ...blocks.flatMap((block, index) =>
      (
        mustKeepLine(blocks, index) &&
        !named.has(`${index}`) &&
        !removed.includes(index)
      ) ?
        [lineOf(index, describe(block))]
      : []
    ),
    ...parts
      .filter(
        part =>
          part.markdown === null &&
          !used.has(part) &&
          !dropped.includes(part.block)
      )
      .map(lineOfPart),
  ];

  if (missing.length) {
    throw new MarkdownRefused(
      `The text leaves out ${missing.slice(0, 5).join(' and ')}${missing.length > 5 ? ` and ${missing.length - 5} more` : ''}. It would be deleted. Put each line back where it belongs. If a block shall go away, send \`edits\` with the whole line [[block …]] as \`find\`.`
    );
  }

  const gone = removed.filter(index => !named.has(`${index}`));
  const kept = new Set<unknown>();
  const spareLinks = new Map<unknown, Link[]>();

  for (const part of parts) {
    if (!part.empty && !used.has(part)) {
      for (const link of linksIn(part.stored)) {
        addTo(spareLinks, link.href, link);
      }
    }
  }

  const keepLooks = (node: RichTextNode, replaced?: Part): RichTextNode => {
    const links = linksIn(node);
    const stored = replaced ? linksIn(replaced.stored) : [];
    const isFree = ({ marks }: Link) => !kept.has(marks[0]);
    const hrefs = new Set(links.map(({ href }) => href));

    links.forEach(({ href, marks }, index) => {
      const other = stored.length === links.length ? stored[index] : undefined;
      const source =
        stored.find(link => link.href === href && isFree(link)) ??
        (other && !hrefs.has(other.href) && isFree(other) ?
          other
        : undefined) ??
        spareLinks.get(href)?.find(isFree);

      if (source) {
        source.marks.forEach(mark => kept.add(mark));
        marks.forEach(mark => {
          mark.attrs = { ...source.marks[0].attrs, href };
        });
      }
    });

    const textAlign = replaced?.stored.attrs?.['textAlign'];

    if (
      !replaced ||
      !textAlign ||
      !isAlignable(node) ||
      !isAlignable(replaced.stored)
    ) {
      return node;
    }

    kept.add(replaced.stored);

    return { ...node, attrs: { ...node.attrs, textAlign } };
  };

  const settle = (
    nodes: RichTextNode[],
    before: Part | undefined,
    after: Part | undefined,
    home: number | null
  ): Item[] => {
    const block = before?.block ?? after?.block ?? home;
    const isGap =
      block !== null &&
      (!before ||
        !after ||
        (before.block === after.block && before.index < after.index));
    const gap =
      isGap ?
        partsIn[block]
          .slice(before ? before.node + 1 : 0, after?.node)
          .filter(part => !used.has(part))
      : [];
    const texts = gap.filter(({ empty }) => !empty);
    const items: Item[] = [];

    if (texts.length === nodes.length) {
      let next = 0;

      for (const part of gap) {
        if (part.empty) {
          put(items, part);
        } else {
          items.push({ node: keepLooks(nodes[next++], part) });
        }
      }

      return items;
    }

    const first = gap.findIndex(({ empty }) => !empty);
    const last = gap.findLastIndex(({ empty }) => !empty);

    gap
      .slice(0, first === -1 ? gap.length : first)
      .forEach(part => put(items, part));
    items.push(...nodes.map(node => ({ node: keepLooks(node) })));
    gap
      .slice(first === -1 ? gap.length : last + 1)
      .forEach(part => put(items, part));

    return items;
  };

  const settled = ({ items, home }: Segment): Item[] => {
    const all: Item[] = [];

    for (let start = 0; start < items.length;) {
      if (items[start].part) {
        all.push(items[start++]);
        continue;
      }

      let end = start;

      while (items[end] && !items[end].part) {
        end++;
      }

      all.push(
        ...settle(
          items.slice(start, end).map(({ node }) => node),
          items[start - 1]?.part,
          items[end]?.part,
          home
        )
      );
      start = end;
    }

    return all;
  };

  return {
    blockPatch: result.flatMap((entry): BlockPatch[] => {
      if (typeof entry === 'number') {
        return [{ keep: entry }];
      }

      if ('content' in entry) {
        return [entry];
      }

      const items = settled(entry);
      const block = entry.base ?? items[0]?.part?.block;
      const source = block === undefined ? undefined : blocks[block];
      const isUnchanged =
        block !== undefined &&
        !!source &&
        items.length === partsIn[block].length &&
        items.every(({ part }, index) => part === partsIn[block][index]) &&
        (entry.base !== null || isPlain(source));

      if (isUnchanged) {
        return [{ keep: block }];
      }

      if (!items.length) {
        return [];
      }

      const base = entry.base === null ? undefined : blocks[entry.base];

      return [
        {
          content: {
            richText: {
              richText: { type: 'doc', content: items.map(({ node }) => node) },
              ...(base &&
                !isPlain(base) && {
                  disabled: base.disabled,
                  blockStyle: base.blockStyle,
                  blockStyleName: base.blockStyleName,
                  timing: base.timing,
                }),
            },
          },
        },
      ];
    }),
    lostLooks: parts.filter(
      part =>
        !used.has(part) &&
        !dropped.includes(part.block) &&
        hasLooks(part.stored, kept)
    ).length,
    ...(gone.length && { removed: gone }),
  };
}
