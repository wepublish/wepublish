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
} from './rich-text-markdown';
import { TimeLimit, timeLimit, TookTooLong } from './time-limit';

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

const CONVERSION_TIME = 1000;
const TIME_PER_PARAGRAPH = 250;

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

const markdownInTime = (node: RichTextNode, within: TimeLimit) => {
  try {
    return within(() => markdownOf(node), TIME_PER_PARAGRAPH);
  } catch (error) {
    if (error instanceof TookTooLong) {
      return null;
    }

    throw error;
  }
};

const partsOf = (blocks: StoredBlock[], within: TimeLimit): Part[] =>
  blocks
    .flatMap((stored, block) =>
      isText(stored) ?
        nodesIn(stored.richText).map((node, index) => ({
          block,
          node: index,
          stored: node,
          markdown: markdownInTime(node, within),
          empty: isEmpty(node),
        }))
      : []
    )
    .map((part, index) => ({ ...part, index }));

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

export function renderBlocks(blocks: StoredBlock[]): string {
  const parts = partsOf(blocks, timeLimit(CONVERSION_TIME));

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

const isSameLabel = (given: string | undefined, line: string) => {
  const actual = letters(line.replace(/^\[\[block [\d.]+:/, ''));

  return (
    !given ||
    letters(given) === actual ||
    (/(…|\.\.\.)$/.test(given) && actual.startsWith(letters(given)))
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

type Item = { node: RichTextNode; part?: Part };
type Segment = { base: number | null; home: number | null; items: Item[] };

export function patchFromMarkdown(
  markdown: string,
  blocks: StoredBlock[]
): MarkdownPatch {
  try {
    return convert(markdown, blocks, timeLimit(CONVERSION_TIME));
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
  within: TimeLimit
): MarkdownPatch {
  const parts = partsOf(blocks, timeLimit(CONVERSION_TIME));
  const partsIn = blocks.map((): Part[] => []);
  const waiting = new Map<string, Part[]>();
  const used = new Set<Part>();
  const named = new Set<string>();
  const result: (Segment | number)[] = [];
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

    for (const node of within(() => nodesOf(text))) {
      if (isEmpty(node)) {
        continue;
      }

      const target = openSegment();
      const stored = storedAs(within(() => markdownOf(node)));

      if (stored) {
        take(target, stored);
      } else {
        target.items.push({ node: forEditor(node) });
      }
    }
  };

  for (const line of markdown.split(/\r?\n/)) {
    const [, position, inner, given] = line.trim().match(PLACEHOLDER) ?? [];

    if (!position) {
      lines.push(line);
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

    const expected = part ? lineOfPart(part) : lineOf(index, describe(block));

    if (!isSameLabel(given?.trim(), expected)) {
      throw new MarkdownRefused(
        `What is inside ${expected} cannot be changed here. Send the line as [[block ${name}]]; a title or lead is changed with \`title\` and \`lead\`, other blocks in the editor.`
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
      result.push(index);
    }
  }

  flush();

  const missing = [
    ...blocks.flatMap((block, index) =>
      mustKeepLine(blocks, index) && !named.has(`${index}`) ?
        [lineOf(index, describe(block))]
      : []
    ),
    ...parts
      .filter(part => part.markdown === null && !used.has(part))
      .map(lineOfPart),
  ];

  if (missing.length) {
    throw new MarkdownRefused(
      `The text leaves out ${missing.slice(0, 5).join(' and ')}${missing.length > 5 ? ` and ${missing.length - 5} more` : ''}. It would be deleted. Put each line back where it belongs; blocks are removed in the editor only.`
    );
  }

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
      part => !used.has(part) && hasLooks(part.stored, kept)
    ).length,
  };
}
