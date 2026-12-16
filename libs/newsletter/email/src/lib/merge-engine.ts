/**
 * Our own reading of Mailchimp's merge-tag language, for issues we send
 * ourselves (P1).
 *
 * The renderer and `conditionTags` write the tags; Mailchimp used to be the only
 * thing that read them. `compileMerge` reads a finished issue once per campaign
 * into text, tags and conditional blocks, and `renderMerge` fills that tree for
 * one recipient with plain string operations — React runs once per campaign,
 * this once per mail.
 *
 * It accepts exactly what the renderer emits (see `parseTag`) and throws a
 * `MergeSyntaxError` on anything else, so a tag nobody can fill is found before
 * the send rather than in an inbox.
 *
 * Every tag is written for the place it stands in (`MergeTagContext`): escaped in
 * HTML text and attributes, as it is in the text part, and without line breaks
 * in the subject. A tag that is all or part of a link's `href` must give a
 * http, https or mailto URL, or the link is dropped and its text kept: a
 * `javascript:` value from user data must never become a link.
 *
 * A tag the scope has no value for is written back as it was, and so is a
 * condition it cannot decide. That is what lets the Mailchimp preview fill the
 * merge fields and leave the system tags to Mailchimp.
 */
import { MERGE_TAG_NAME_SOURCE } from './merge-tags';

/** What a template is: the issue's HTML, its text part, or the subject. */
export type MergeTemplateKind = 'html' | 'plain' | 'subject';

/**
 * Where a tag stands. `htmlHref` is a tag inside an `href`, whose whole value
 * must be a safe URL once it is filled.
 */
export type MergeTagContext =
  'htmlText' | 'htmlAttribute' | 'htmlHref' | 'plain' | 'subject';

/** A tag as the validator sees it: values, conditions and internal tags. */
export type MergeTagRef =
  | { kind: 'value'; name: string }
  | { kind: 'html'; name: string }
  | { kind: 'link'; position: number }
  | { kind: 'open' }
  | { kind: 'honeypot' }
  | { kind: 'inList'; listId: string }
  | { kind: 'interested'; category: string; group: string }
  | { kind: 'condition'; name: string };

export type MergeTest =
  | { kind: 'compare'; name: string; operator: '=' | '!='; value: string }
  | { kind: 'present'; name: string; negate: boolean }
  | { kind: 'interested'; category: string; group: string }
  | { kind: 'inList'; listId: string };

export type MergeNode =
  | { type: 'text'; text: string }
  | { type: 'tag'; tag: MergeTagRef; context: MergeTagContext; raw: string }
  | {
      /**
       * An `href` carrying a tag. `prefix` and `suffix` are the attribute
       * around its value (` href="` and `"`), `parts` the value with its text
       * already decoded, `source` the value as written and `raw` the whole
       * attribute.
       */
      type: 'href';
      prefix: string;
      suffix: string;
      parts: MergeNode[];
      source: string;
      raw: string;
    }
  | {
      type: 'block';
      test: MergeTest;
      context: MergeTagContext;
      open: string;
      then: MergeNode[];
      elseTag?: string;
      otherwise: MergeNode[];
      close: string;
    };

export interface MergeTemplate {
  kind: MergeTemplateKind;
  nodes: MergeNode[];
}

/** What one recipient's mail, a preview or the web version is filled with. */
export interface MergeScope {
  /** Merge field values by tag, the fallback already applied. */
  fields: Record<string, string>;
  /** System tag values by name (`UNSUB`, `LIST:ADDRESS`, `ARCHIVE_PAGE`). */
  system: Record<string, string>;
  /** `HTML:` tags by name, as HTML and as text. */
  html?: Record<string, { html: string; text: string }>;
  isInterested?: (category: string, group: string) => boolean | undefined;
  isInList?: (listId: string) => boolean | undefined;
  /** The internal tags: tracked links, the pixel and the honeypot. */
  wep?: { link: (position: number) => string; open: string; honeypot: string };
  /** A link whose `href` did not give a safe URL, so only its text is left. */
  onDroppedLink?: (source: string, value: string) => void;
}

export class MergeSyntaxError extends Error {
  override name = 'MergeSyntaxError';
}

export interface MergeTagUse {
  tag: MergeTagRef;
  context: MergeTagContext;
  /** The tag as it reads, entities decoded: what a message names. */
  raw: string;
}

type ParsedTag =
  | { control: 'open'; test: MergeTest; closer: Closer }
  | { control: 'else' }
  | { control: 'close'; closer: Closer }
  | { control?: undefined; tag: MergeTagRef };

type Closer = 'IF' | 'INTERESTED' | 'INLIST';

const NAME = MERGE_TAG_NAME_SOURCE;
const IF_COMPARE = new RegExp(`^IF:(${NAME})(!=|=)([\\s\\S]*)$`);
const IF_PRESENT = new RegExp(`^IF:(${NAME})$`);
const IF_NOT = new RegExp(`^IFNOT:(${NAME})$`);
const INTERESTED = /^INTERESTED:([^:,]+):([^:,]+)$/;
const IN_LIST = /^INLIST:([0-9A-F]{32})$/;
const HTML_TAG = new RegExp(`^HTML:(${NAME})$`);
const WEP_LINK = /^WEP:LINK:(\d{1,5})$/;
const VALUE = new RegExp(`^${NAME}$`);
/** Prefixes that only ever start a tag of their own kind, never a field. */
const RESERVED =
  /^(IF|IFNOT|ELSE|ELSEIF|END|INTERESTED|INLIST|HTML|WEP|MC|DATE):/;

const display = (body: string) => `*|${body}|*`;

function parseTag(body: string): ParsedTag {
  if (body === 'ELSE:') {
    return { control: 'else' };
  }

  if (body === 'END:IF' || body === 'END:INTERESTED' || body === 'END:INLIST') {
    return { control: 'close', closer: body.slice(4) as Closer };
  }

  let match = IF_COMPARE.exec(body);

  if (match) {
    return {
      control: 'open',
      closer: 'IF',
      test: {
        kind: 'compare',
        name: match[1],
        operator: match[2] as '=' | '!=',
        value: match[3],
      },
    };
  }

  match = IF_PRESENT.exec(body) ?? IF_NOT.exec(body);

  if (match) {
    return {
      control: 'open',
      closer: 'IF',
      test: {
        kind: 'present',
        name: match[1],
        negate: body.startsWith('IFNOT:'),
      },
    };
  }

  match = INTERESTED.exec(body);

  if (match) {
    return {
      control: 'open',
      closer: 'INTERESTED',
      test: { kind: 'interested', category: match[1], group: match[2] },
    };
  }

  match = IN_LIST.exec(body);

  if (match) {
    return {
      control: 'open',
      closer: 'INLIST',
      test: { kind: 'inList', listId: match[1] },
    };
  }

  match = HTML_TAG.exec(body);

  if (match) {
    return { tag: { kind: 'html', name: match[1] } };
  }

  match = WEP_LINK.exec(body);

  if (match) {
    return { tag: { kind: 'link', position: Number(match[1]) } };
  }

  if (body === 'WEP:OPEN') {
    return { tag: { kind: 'open' } };
  }

  if (body === 'WEP:HONEYPOT') {
    return { tag: { kind: 'honeypot' } };
  }

  if (VALUE.test(body) && !RESERVED.test(body)) {
    return { tag: { kind: 'value', name: body } };
  }

  throw new MergeSyntaxError(`Unbekannter Merge-Tag «${display(body)}»`);
}

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

/**
 * The entities `renderToStaticMarkup` writes (`&amp;`, `&lt;`, `&gt;`,
 * `&quot;`, `&#x27;`) and numeric ones. A condition's value is compared as the
 * editor typed it, not as React escaped it.
 */
export function decodeEntities(value: string): string {
  return value.replace(
    /&(#x[0-9a-f]+|#\d+|[a-z]+);/gi,
    (entity, code: string) => {
      if (code[0] === '#') {
        const point =
          code[1] === 'x' || code[1] === 'X' ?
            parseInt(code.slice(2), 16)
          : parseInt(code.slice(1), 10);

        return point > 0 && point <= 0x10ffff ?
            String.fromCodePoint(point)
          : entity;
      }

      return NAMED_ENTITIES[code.toLowerCase()] ?? entity;
    }
  );
}

const escapeHtml = (value: string) =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#x27;');

/** Control characters other than the line feed; CR and CRLF become LF first. */
const withoutControls = (value: string) =>
  value
    .replace(/\r\n?/g, '\n')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/g, '');

/** Every control character and line separator: nothing can start a header. */
const forSubject = (value: string) =>
  // eslint-disable-next-line no-control-regex
  value.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, '');

const SAFE_SCHEMES = new Set(['http:', 'https:', 'mailto:']);

/** The URL to write, or nothing when the value is no http, https or mailto URL. */
export function safeUrl(value: string): string | undefined {
  let parsed: URL;

  try {
    parsed = new URL(value.trim());
  } catch {
    return undefined;
  }

  if (!SAFE_SCHEMES.has(parsed.protocol)) {
    return undefined;
  }

  if (parsed.protocol === 'mailto:') {
    return parsed.pathname.includes('@') ? parsed.href : undefined;
  }

  return parsed.hostname ? parsed.href : undefined;
}

type Flat =
  | { type: 'text'; text: string }
  | {
      type: 'tag';
      parsed: ParsedTag;
      context: MergeTagContext;
      raw: string;
      body: string;
    }
  | Extract<MergeNode, { type: 'href' }>;

/**
 * The tags in one run of text that holds no markup: a text node, a comment, an
 * attribute's value, or the whole of a plain template.
 */
function scanText(
  text: string,
  context: MergeTagContext,
  decode: boolean,
  out: Flat[]
): void {
  let at = 0;

  while (at < text.length) {
    const start = text.indexOf('*|', at);

    if (start === -1) {
      break;
    }

    const end = text.indexOf('|*', start + 2);

    if (end === -1) {
      const rest = text.slice(start, start + 40);
      throw new MergeSyntaxError(`Merge-Tag «${rest}» wird nicht geschlossen`);
    }

    if (start > at) {
      out.push({ type: 'text', text: text.slice(at, start) });
    }

    const raw = text.slice(start, end + 2);
    const body = decode ? decodeEntities(raw.slice(2, -2)) : raw.slice(2, -2);
    const parsed = parseTag(body);

    if (
      parsed.control &&
      context !== 'htmlText' &&
      context !== 'plain' &&
      context !== 'subject'
    ) {
      throw new MergeSyntaxError(
        `Bedingung «${display(body)}» steht in einem HTML-Attribut`
      );
    }

    out.push({ type: 'tag', parsed, context, raw, body });
    at = end + 2;
  }

  if (at < text.length) {
    out.push({ type: 'text', text: text.slice(at) });
  }
}

const RAW_TEXT_ELEMENTS = new Set(['style', 'script']);
const ATTRIBUTE =
  /^(\s*)([^\s"'>/=]+)(?:(\s*=\s*)(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/;

/** One start tag, from `<` to `>`, with the tags in its attribute values. */
function scanStartTag(
  html: string,
  at: number,
  name: string,
  out: Flat[]
): number {
  let position = at + 1 + name.length;
  out.push({ type: 'text', text: html.slice(at, position) });

  while (position < html.length) {
    const close = /^\s*\/?>/.exec(html.slice(position, position + 64));

    if (close) {
      out.push({ type: 'text', text: close[0] });
      return position + close[0].length;
    }

    const attribute = ATTRIBUTE.exec(html.slice(position));

    if (!attribute) {
      out.push({ type: 'text', text: html[position] });
      position++;
      continue;
    }

    const [raw, space, attributeName, equals] = attribute;
    const value = attribute[4] ?? attribute[5] ?? attribute[6];
    position += raw.length;

    if (value === undefined || !value.includes('*|')) {
      out.push({ type: 'text', text: raw });
      continue;
    }

    const quote =
      attribute[4] !== undefined ? '"'
      : attribute[5] !== undefined ? "'"
      : '';
    const prefix = `${space}${attributeName}${equals}${quote}`;

    if (attributeName.toLowerCase() === 'href') {
      const parts: Flat[] = [];
      scanText(value, 'htmlHref', true, parts);

      out.push({
        type: 'href',
        prefix,
        suffix: quote,
        source: value,
        raw,
        parts: parts.map(part =>
          part.type === 'text' ?
            { type: 'text', text: decodeEntities(part.text) }
          : toNode(part)
        ),
      });
    } else {
      out.push({ type: 'text', text: prefix });
      scanText(value, 'htmlAttribute', true, out);
      out.push({ type: 'text', text: quote });
    }
  }

  return position;
}

function scanHtml(html: string): Flat[] {
  const out: Flat[] = [];
  let at = 0;

  while (at < html.length) {
    const lt = html.indexOf('<', at);
    const textEnd = lt === -1 ? html.length : lt;

    if (textEnd > at) {
      scanText(html.slice(at, textEnd), 'htmlText', true, out);
    }

    if (lt === -1) {
      break;
    }

    if (html.startsWith('<!--', lt)) {
      const end = html.indexOf('-->', lt + 4);
      const stop = end === -1 ? html.length : end;
      out.push({ type: 'text', text: '<!--' });
      scanText(html.slice(lt + 4, stop), 'htmlText', true, out);
      out.push({ type: 'text', text: html.slice(stop, stop + 3) });
      at = Math.min(html.length, stop + 3);
      continue;
    }

    const start = /^<([a-zA-Z][^\s/>]*)/.exec(html.slice(lt, lt + 64));

    if (start) {
      at = scanStartTag(html, lt, start[1], out);
      const element = start[1].toLowerCase();

      if (RAW_TEXT_ELEMENTS.has(element)) {
        const end = html.toLowerCase().indexOf(`</${element}`, at);
        const stop = end === -1 ? html.length : end;
        out.push({ type: 'text', text: html.slice(at, stop) });
        at = stop;
      }

      continue;
    }

    if (/^<[/!?]/.test(html.slice(lt, lt + 2))) {
      const gt = html.indexOf('>', lt);
      const stop = gt === -1 ? html.length : gt + 1;
      out.push({ type: 'text', text: html.slice(lt, stop) });
      at = stop;
      continue;
    }

    out.push({ type: 'text', text: '<' });
    at = lt + 1;
  }

  return out;
}

function toNode(flat: Flat): MergeNode {
  if (flat.type !== 'tag') {
    return flat;
  }

  if (flat.parsed.control) {
    throw new MergeSyntaxError(
      `Bedingung «${display(flat.body)}» steht in einem HTML-Attribut`
    );
  }

  return {
    type: 'tag',
    tag: flat.parsed.tag,
    context: flat.context,
    raw: flat.raw,
  };
}

interface Frame {
  block: Extract<MergeNode, { type: 'block' }>;
  closer: Closer;
  display: string;
  inElse: boolean;
}

const append = (list: MergeNode[], node: MergeNode) => {
  const last = list[list.length - 1];

  if (node.type === 'text' && last?.type === 'text') {
    last.text += node.text;
  } else {
    list.push(node);
  }
};

function buildTree(flats: Flat[]): MergeNode[] {
  const root: MergeNode[] = [];
  const stack: Frame[] = [];
  const current = () => {
    const top = stack[stack.length - 1];
    return (
      !top ? root
      : top.inElse ? top.block.otherwise
      : top.block.then
    );
  };

  for (const flat of flats) {
    if (flat.type !== 'tag' || !flat.parsed.control) {
      append(current(), flat.type === 'text' ? { ...flat } : toNode(flat));
      continue;
    }

    const parsed = flat.parsed;

    if (parsed.control === 'open') {
      const block: Frame['block'] = {
        type: 'block',
        test: parsed.test,
        context: flat.context,
        open: flat.raw,
        then: [],
        otherwise: [],
        close: '',
      };

      append(current(), block);
      stack.push({
        block,
        closer: parsed.closer,
        display: display(flat.body),
        inElse: false,
      });
    } else if (parsed.control === 'else') {
      const top = stack[stack.length - 1];

      if (!top) {
        throw new MergeSyntaxError(
          `«${display(flat.body)}» steht ausserhalb einer Bedingung`
        );
      }

      if (top.inElse) {
        throw new MergeSyntaxError(
          `Bedingung «${top.display}» hat mehr als ein «${display(flat.body)}»`
        );
      }

      top.inElse = true;
      top.block.elseTag = flat.raw;
    } else {
      const top = stack[stack.length - 1];

      if (!top || top.closer !== parsed.closer) {
        throw new MergeSyntaxError(
          `«${display(flat.body)}» schliesst keine offene Bedingung`
        );
      }

      top.block.close = flat.raw;
      stack.pop();
    }
  }

  const open = stack[stack.length - 1];

  if (open) {
    throw new MergeSyntaxError(
      `Bedingung «${open.display}» wird nicht geschlossen`
    );
  }

  return root;
}

export function compileMerge(
  source: string,
  kind: MergeTemplateKind
): MergeTemplate {
  let flats: Flat[];

  if (kind === 'html') {
    flats = scanHtml(source);
  } else {
    flats = [];
    scanText(source, kind, false, flats);
  }

  return { kind, nodes: buildTree(flats) };
}

const testTag = (test: MergeTest): MergeTagRef => {
  switch (test.kind) {
    case 'interested':
      return { kind: 'interested', category: test.category, group: test.group };
    case 'inList':
      return { kind: 'inList', listId: test.listId };
    default:
      return { kind: 'condition', name: test.name };
  }
};

const readable = (raw: string, context: MergeTagContext) =>
  context === 'plain' || context === 'subject' ? raw : decodeEntities(raw);

/** Every tag of a template in reading order, conditions included. */
export function mergeTagsOf(template: MergeTemplate): MergeTagUse[] {
  const found: MergeTagUse[] = [];

  const walk = (nodes: MergeNode[]) => {
    for (const node of nodes) {
      if (node.type === 'tag') {
        found.push({
          tag: node.tag,
          context: node.context,
          raw: readable(node.raw, node.context),
        });
      } else if (node.type === 'href') {
        walk(node.parts);
      } else if (node.type === 'block') {
        found.push({
          tag: testTag(node.test),
          context: node.context,
          raw: readable(node.open, node.context),
        });
        walk(node.then);
        walk(node.otherwise);
      }
    }
  };

  walk(template.nodes);

  return found;
}

const valueOf = (scope: MergeScope, name: string): string | undefined =>
  Object.prototype.hasOwnProperty.call(scope.fields, name) ? scope.fields[name]
  : Object.prototype.hasOwnProperty.call(scope.system, name) ?
    scope.system[name]
  : undefined;

function decide(test: MergeTest, scope: MergeScope): boolean | undefined {
  switch (test.kind) {
    case 'compare': {
      const value = valueOf(scope, test.name);

      if (value === undefined) {
        return undefined;
      }

      return test.operator === '=' ?
          value === test.value
        : value !== test.value;
    }
    case 'present': {
      const value = valueOf(scope, test.name);

      if (value === undefined) {
        return undefined;
      }

      return test.negate ? value === '' : value !== '';
    }
    case 'interested':
      return scope.isInterested?.(test.category, test.group);
    case 'inList':
      return scope.isInList?.(test.listId);
  }
}

/** The raw value a tag stands for, before it is written for its context. */
function resolve(
  tag: MergeTagRef,
  context: MergeTagContext,
  scope: MergeScope
): string | undefined {
  switch (tag.kind) {
    case 'value':
      return valueOf(scope, tag.name);
    case 'html': {
      const value = scope.html?.[tag.name];
      return value && (context === 'htmlText' ? value.html : value.text);
    }
    case 'link':
      return scope.wep?.link(tag.position);
    case 'open':
    case 'honeypot':
      if (!scope.wep) {
        return undefined;
      }

      return context === 'htmlText' ? scope.wep[tag.kind] : '';
    default:
      return undefined;
  }
}

function write(
  value: string,
  tag: MergeTagRef,
  context: MergeTagContext
): string {
  const isHtml =
    context === 'htmlText' &&
    (tag.kind === 'html' || tag.kind === 'open' || tag.kind === 'honeypot');

  if (isHtml) {
    return value;
  }

  switch (context) {
    case 'htmlText':
      return escapeHtml(withoutControls(value)).replace(/\n/g, '<br>');
    case 'htmlAttribute':
    case 'htmlHref':
      return escapeHtml(withoutControls(value));
    case 'plain':
      return withoutControls(value);
    case 'subject':
      return forSubject(value);
  }
}

function renderHref(
  node: Extract<MergeNode, { type: 'href' }>,
  scope: MergeScope
): string {
  let url = '';

  for (const part of node.parts) {
    if (part.type === 'text') {
      url += part.text;
      continue;
    }

    if (part.type !== 'tag') {
      return node.raw;
    }

    const value = resolve(part.tag, 'htmlHref', scope);

    if (value === undefined) {
      return node.raw;
    }

    url += value;
  }

  const safe = safeUrl(url);

  if (!safe) {
    scope.onDroppedLink?.(node.source, url);
    return '';
  }

  return `${node.prefix}${escapeHtml(safe)}${node.suffix}`;
}

function renderNodes(nodes: MergeNode[], scope: MergeScope): string {
  let out = '';

  for (const node of nodes) {
    switch (node.type) {
      case 'text':
        out += node.text;
        break;
      case 'tag': {
        const value = resolve(node.tag, node.context, scope);
        out +=
          value === undefined ? node.raw : write(value, node.tag, node.context);
        break;
      }
      case 'href':
        out += renderHref(node, scope);
        break;
      case 'block': {
        const result = decide(node.test, scope);

        if (result === undefined) {
          out += node.open + renderNodes(node.then, scope);

          if (node.elseTag !== undefined) {
            out += node.elseTag + renderNodes(node.otherwise, scope);
          }

          out += node.close;
        } else {
          out += renderNodes(result ? node.then : node.otherwise, scope);
        }

        break;
      }
    }
  }

  return out;
}

export function renderMerge(
  template: MergeTemplate,
  scope: MergeScope
): string {
  return renderNodes(template.nodes, scope);
}
