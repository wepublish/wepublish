import { wordChanges } from './wordChanges';

export type BlockTextFieldMatch = {
  kind: 'field';
  block: HTMLElement;
  field: HTMLTextAreaElement | HTMLInputElement;
  start: number;
  end: number;
  text: string;
  exact: boolean;
};

export type BlockTextContentMatch = {
  kind: 'content';
  block: HTMLElement;
  root: HTMLElement;
  ranges: Range[];
  text: string;
  exact: boolean;
};

export type BlockTextMatch = BlockTextFieldMatch | BlockTextContentMatch;

export type BlockTextReplacement = {
  undo: () => boolean;
};

export type LocateBlockTextOptions = {
  blockKey?: string;
  container?: ParentNode;
  limit?: number;
};

type Normalized = {
  text: string;
  folded: string;
  starts: number[];
  ends: number[];
};

type Hit = { start: number; end: number; exact: boolean };

type Piece = { node: Text; start: number; end: number };

type RichTextEditor = {
  isEditable: boolean;
  view: {
    posAtDOM: (node: Node, offset: number) => number;
    dispatch: (transaction: unknown) => void;
  };
  state: {
    doc: {
      content: { size: number };
      textBetween: (
        from: number,
        to: number,
        blockSeparator?: string
      ) => string;
      slice: (from: number, to: number) => unknown;
    };
    tr: RichTextTransaction;
  };
};

type RichTextTransaction = {
  insertText: (text: string, from: number, to: number) => RichTextTransaction;
  replace: (from: number, to: number, slice: unknown) => RichTextTransaction;
};

const BLOCK = '[data-block-key]';
const CONTENT = '.tiptap, [contenteditable="true"]';
const FIELD = 'textarea, input:not([type]), input[type="text"]';
const NOT_TEXT =
  '[contenteditable="false"], .ProseMirror-widget, .ProseMirror-separator';
const PARAGRAPH =
  'p, div, li, ul, ol, h1, h2, h3, h4, h5, h6, blockquote, pre, table, tr, td, th, figure, figcaption';

const MIN_QUOTE_LENGTH = 2;
const MIN_PART_LENGTH = 8;
const DEFAULT_LIMIT = 20;

const IGNORED = /[\u00ad\u200b-\u200d\u2060]/;
const SPACE = /\s/;
const DOUBLE_QUOTES = '«»„“”‟"';
const SINGLE_QUOTES = "‹›‚‘’‛'`´";
const DASHES = '‐‑‒–—―−';
const SHORTENED = /\s*(?:\[\.\.\.\]|\(\.\.\.\)|\.\.\.)\s*/;

const plain = (char: string): string =>
  DOUBLE_QUOTES.includes(char) ? '"'
  : SINGLE_QUOTES.includes(char) ? "'"
  : DASHES.includes(char) ? '-'
  : char === '…' ? '...'
  : char;

const fold = (char: string): string => {
  const lower = char.toLowerCase();

  return lower.length === 1 ? lower : char;
};

function normalize(raw: string): Normalized {
  const normalized: Normalized = { text: '', folded: '', starts: [], ends: [] };

  for (let index = 0; index < raw.length; index++) {
    const char = raw[index];

    if (IGNORED.test(char)) {
      continue;
    }

    if (SPACE.test(char)) {
      if (normalized.text.endsWith(' ')) {
        normalized.ends[normalized.ends.length - 1] = index + 1;
      } else if (normalized.text) {
        normalized.text += ' ';
        normalized.folded += ' ';
        normalized.starts.push(index);
        normalized.ends.push(index + 1);
      }

      continue;
    }

    for (const part of plain(char)) {
      normalized.text += part;
      normalized.folded += fold(part);
      normalized.starts.push(index);
      normalized.ends.push(index + 1);
    }
  }

  return normalized;
}

const occurrences = (haystack: string, needle: string): number[] => {
  const found: number[] = [];

  if (needle.length < MIN_QUOTE_LENGTH) {
    return found;
  }

  for (
    let index = haystack.indexOf(needle);
    index !== -1;
    index = haystack.indexOf(needle, index + needle.length)
  ) {
    found.push(index);
  }

  return found;
};

const unquoted = (needle: string): string | undefined =>
  /^(["']).+\1$/.test(needle) ? needle.slice(1, -1).trim() : undefined;

const longestPart = (needle: string): string | undefined => {
  const parts = needle.split(SHORTENED);

  if (parts.length < 2) {
    return undefined;
  }

  const longest = parts.reduce((left, right) =>
    right.length > left.length ? right : left
  );

  return longest.length >= MIN_PART_LENGTH ? longest : undefined;
};

function search(source: Normalized, quote: string): Hit[] {
  const needle = normalize(quote);
  const wanted = needle.text.trimEnd();
  const folded = needle.folded.trimEnd();
  const hits = (indexes: number[], length: number, exact: boolean) =>
    indexes.map(index => ({
      start: source.starts[index],
      end: source.ends[index + length - 1],
      exact,
    }));

  const exact = occurrences(source.text, wanted);

  if (exact.length) {
    return hits(exact, wanted.length, true);
  }

  const loose = [folded, unquoted(folded), longestPart(folded)].filter(
    (candidate): candidate is string => !!candidate
  );

  for (const candidate of loose) {
    const found = occurrences(source.folded, candidate);

    if (found.length) {
      return hits(found, candidate.length, false);
    }
  }

  return [];
}

const blocksIn = (container: ParentNode) => [
  ...container.querySelectorAll<HTMLElement>(BLOCK),
];

export const findBlock = (
  blockKey: string,
  container: ParentNode = document
): HTMLElement | null =>
  blocksIn(container).find(
    candidate => candidate.dataset['blockKey'] === blockKey
  ) ?? null;

const isField = (
  element: Element
): element is HTMLTextAreaElement | HTMLInputElement =>
  element instanceof HTMLTextAreaElement || element instanceof HTMLInputElement;

const paragraphOf = (node: Text, root: HTMLElement): Element => {
  const paragraph = node.parentElement?.closest(PARAGRAPH);

  return paragraph && root.contains(paragraph) ? paragraph : root;
};

function contentOf(root: HTMLElement): { raw: string; pieces: Piece[] } {
  const pieces: Piece[] = [];
  const walker = document.createTreeWalker(
    root,
    NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT
  );
  let raw = '';
  let paragraph: Element | undefined;
  let broken = false;

  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node instanceof HTMLBRElement) {
      broken = true;
      continue;
    }

    if (!(node instanceof Text) || !node.data) {
      continue;
    }

    const excluded = node.parentElement?.closest(NOT_TEXT);

    if (excluded && excluded !== root && root.contains(excluded)) {
      continue;
    }

    const own = paragraphOf(node, root);

    if (raw && (broken || own !== paragraph)) {
      raw += '\n';
    }

    paragraph = own;
    broken = false;
    pieces.push({
      node,
      start: raw.length,
      end: raw.length + node.data.length,
    });
    raw += node.data;
  }

  return { raw, pieces };
}

function contentMatches(block: HTMLElement, root: HTMLElement, quote: string) {
  const { raw, pieces } = contentOf(root);

  return search(normalize(raw), quote).map((hit): BlockTextContentMatch => {
    const ranges = pieces
      .filter(piece => piece.start < hit.end && piece.end > hit.start)
      .map(piece => {
        const range = document.createRange();
        range.setStart(
          piece.node,
          Math.max(hit.start, piece.start) - piece.start
        );
        range.setEnd(piece.node, Math.min(hit.end, piece.end) - piece.start);

        return range;
      });
    const text = ranges.map(range => range.toString()).join('');

    return {
      kind: 'content',
      block,
      root,
      ranges,
      text,
      exact: hit.exact && text.length === hit.end - hit.start,
    };
  });
}

const fieldMatches = (
  block: HTMLElement,
  field: HTMLTextAreaElement | HTMLInputElement,
  quote: string
) =>
  search(normalize(field.value), quote).map(
    ({ start, end, exact }): BlockTextFieldMatch => ({
      kind: 'field',
      block,
      field,
      start,
      end,
      text: field.value.slice(start, end),
      exact,
    })
  );

const textSources = (scope: ParentNode) =>
  [...scope.querySelectorAll<HTMLElement>(`${FIELD}, ${CONTENT}`)].flatMap(
    source => {
      const block = source.closest<HTMLElement>(BLOCK);

      return (
          !block ||
            source.parentElement?.closest(CONTENT) ||
            source.getAttribute('aria-hidden') === 'true'
        ) ?
          []
        : [{ source, block }];
    }
  );

const ADDRESS = /^\s*(?:https?:\/\/|www\.|mailto:)\S+\s*$/i;

export function readBlockText(
  blockKey: string,
  container: ParentNode = document
): string {
  const block = findBlock(blockKey, container);

  return (block ? textSources(block) : [])
    .map(({ source }) =>
      isField(source) ? source.value : contentOf(source).raw
    )
    .filter(text => text.trim() && !ADDRESS.test(text))
    .join('\n');
}

export function locateBlockText(
  quote: string,
  {
    blockKey,
    container = document,
    limit = DEFAULT_LIMIT,
  }: LocateBlockTextOptions = {}
): BlockTextMatch[] {
  const scope =
    blockKey === undefined ? container : findBlock(blockKey, container);

  if (!scope) {
    return [];
  }

  const matches: BlockTextMatch[] = [];

  for (const { source, block } of textSources(scope)) {
    matches.push(
      ...(isField(source) ?
        fieldMatches(block, source, quote)
      : contentMatches(block, source, quote))
    );

    if (matches.length >= limit) {
      return matches.slice(0, limit);
    }
  }

  return matches;
}

const MIRRORED = [
  'box-sizing',
  'border-top-width',
  'border-right-width',
  'border-bottom-width',
  'border-left-width',
  'padding-top',
  'padding-right',
  'padding-bottom',
  'padding-left',
  'font-family',
  'font-size',
  'font-weight',
  'font-style',
  'font-variant',
  'font-stretch',
  'line-height',
  'letter-spacing',
  'word-spacing',
  'text-transform',
  'text-indent',
  'text-align',
  'tab-size',
  'direction',
  'hyphens',
  'word-break',
];

function fieldRects({ field, start, end }: BlockTextFieldMatch): DOMRect[] {
  const box = field.getBoundingClientRect();
  const computed = window.getComputedStyle(field);
  const mirror = document.createElement('div');

  MIRRORED.forEach(property =>
    mirror.style.setProperty(property, computed.getPropertyValue(property))
  );
  Object.assign(mirror.style, {
    position: 'fixed',
    top: `${box.top}px`,
    left: `${box.left}px`,
    width: `${box.width}px`,
    height: `${box.height}px`,
    borderStyle: 'solid',
    borderColor: 'transparent',
    overflow: 'hidden',
    visibility: 'hidden',
    pointerEvents: 'none',
    whiteSpace: field instanceof HTMLTextAreaElement ? 'pre-wrap' : 'pre',
    overflowWrap: 'break-word',
  });
  mirror.textContent = field.value;
  document.body.append(mirror);
  mirror.scrollTop = field.scrollTop;
  mirror.scrollLeft = field.scrollLeft;

  const text = mirror.firstChild;
  const rects: DOMRect[] = [];

  if (text) {
    const range = document.createRange();
    range.setStart(text, start);
    range.setEnd(text, end);
    rects.push(...range.getClientRects());
  }

  mirror.remove();

  return rects;
}

export type BlockTextRect = {
  top: number;
  left: number;
  width: number;
  height: number;
};

const sameLine = (left: BlockTextRect, right: BlockTextRect) =>
  Math.abs(left.top - right.top) < 2 &&
  Math.abs(left.height - right.height) < 2 &&
  right.left <= left.left + left.width + 1;

export function blockTextRects(match: BlockTextMatch): BlockTextRect[] {
  const rects =
    match.kind === 'field' ?
      fieldRects(match)
    : match.ranges.flatMap(range => [...range.getClientRects()]);

  return rects
    .filter(({ width, height }) => width > 0 && height > 0)
    .reduce<BlockTextRect[]>((lines, { top, left, width, height }) => {
      const line = lines[lines.length - 1];
      const rect = { top, left, width, height };

      if (line && sameLine(line, rect)) {
        line.width = Math.max(line.width, left + width - line.left);

        return lines;
      }

      return [...lines, rect];
    }, []);
}

const typeInto = (
  field: HTMLTextAreaElement | HTMLInputElement,
  value: string
) => {
  const prototype =
    field instanceof HTMLTextAreaElement ?
      HTMLTextAreaElement.prototype
    : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(prototype, 'value')?.set;

  if (setter) {
    setter.call(field, value);
  } else {
    field.value = value;
  }

  field.dispatchEvent(new Event('input', { bubbles: true }));
};

const KNOWN_AGAIN_BY = 20;

// A short replacement, let alone a deletion, does not show by itself that the
// place is still the same. What stands around it then has to be the same too.
const surroundings = (text: string, start: number, replacement: string) => {
  const reach = Math.max(0, KNOWN_AGAIN_BY - replacement.length);
  const end = start + replacement.length;

  return [
    text.slice(Math.max(0, start - reach), start),
    text.slice(end, end + reach),
  ].join('\0');
};

function replaceInField(
  { field, start, end, text }: BlockTextFieldMatch,
  replacement: string
): BlockTextReplacement | null {
  if (
    field.disabled ||
    field.readOnly ||
    field.value.slice(start, end) !== text
  ) {
    return null;
  }

  const swap = (from: string, to: string) => {
    if (
      !field.isConnected ||
      field.disabled ||
      field.readOnly ||
      field.value.slice(start, start + from.length) !== from
    ) {
      return false;
    }

    typeInto(
      field,
      field.value.slice(0, start) + to + field.value.slice(start + from.length)
    );

    return true;
  };

  if (!swap(text, replacement)) {
    return null;
  }

  const around = surroundings(field.value, start, replacement);

  return {
    undo: () =>
      surroundings(field.value, start, replacement) === around &&
      swap(replacement, text),
  };
}

const isRichTextEditor = (candidate: unknown): candidate is RichTextEditor =>
  typeof candidate === 'object' &&
  candidate !== null &&
  'view' in candidate &&
  'state' in candidate &&
  'isEditable' in candidate;

function replaceInContent(
  { root, ranges, text }: BlockTextContentMatch,
  replacement: string
): BlockTextReplacement | null {
  const editor: unknown = (root as HTMLElement & { editor?: unknown }).editor;
  const first = ranges[0];
  const last = ranges[ranges.length - 1];

  if (!isRichTextEditor(editor) || !first || !last) {
    return null;
  }

  const from = editor.view.posAtDOM(first.startContainer, first.startOffset);
  const to = editor.view.posAtDOM(last.endContainer, last.endOffset);
  const holds = (expected: string, end: number) =>
    root.isConnected &&
    editor.isEditable &&
    end <= editor.state.doc.content.size &&
    editor.state.doc.textBetween(from, end) === expected;

  if (!holds(text, to)) {
    return null;
  }

  const before = editor.state.doc.slice(from, to);
  // Offsets only line up with positions while nothing but text is in between.
  const changes =
    to - from === text.length ?
      wordChanges(text, replacement)
    : [{ start: 0, end: to - from, text: replacement }];

  // From the back, so the positions in front stay right. Links and formatting
  // around the changed words are left alone.
  editor.view.dispatch(
    changes.reduceRight(
      (transaction, change) =>
        transaction.insertText(
          change.text,
          from + change.start,
          from + change.end
        ),
      editor.state.tr
    )
  );

  const around = () => {
    const { doc } = editor.state;
    const reach = Math.max(0, KNOWN_AGAIN_BY - replacement.length);
    const end = from + replacement.length;
    const { size } = doc.content;

    return end > size ? null : (
        [
          doc.textBetween(Math.max(0, from - reach), from, '\n'),
          doc.textBetween(end, Math.min(size, end + reach), '\n'),
        ].join('\0')
      );
  };
  const surrounding = around();

  return {
    undo: () => {
      const end = from + replacement.length;

      if (!holds(replacement, end) || around() !== surrounding) {
        return false;
      }

      editor.view.dispatch(editor.state.tr.replace(from, end, before));

      return true;
    },
  };
}

export const replaceBlockText = (
  match: BlockTextMatch,
  replacement: string
): BlockTextReplacement | null =>
  match.kind === 'field' ?
    replaceInField(match, replacement)
  : replaceInContent(match, replacement);
