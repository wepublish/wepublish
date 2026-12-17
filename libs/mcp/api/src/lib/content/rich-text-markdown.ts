import { slugify } from '@wepublish/utils';
import { Lexer, Token, Tokens } from 'marked';

export type RichTextMark = { type: string; attrs?: Record<string, unknown> };

export type RichTextNode = {
  type: string;
  attrs?: Record<string, unknown>;
  content?: RichTextNode[];
  marks?: RichTextMark[];
  text?: string;
};

export class MarkdownRefused extends Error {}

type Run = { text: string; marks: RichTextMark[] } | 'break';

type Style = { escape: 0 | 1 | 2; signs: Record<string, [string, string]> };

const MARKS = [
  'link',
  'bold',
  'italic',
  'strike',
  'underline',
  'highlight',
  'subscript',
  'superscript',
  'code',
];

const TAGS: Record<string, string> = {
  u: 'underline',
  sub: 'subscript',
  sup: 'superscript',
  mark: 'highlight',
  b: 'bold',
  strong: 'bold',
  i: 'italic',
  em: 'italic',
  s: 'strike',
  del: 'strike',
};

const tagSigns: Record<string, [string, string]> = {
  underline: ['<u>', '</u>'],
  subscript: ['<sub>', '</sub>'],
  superscript: ['<sup>', '</sup>'],
  highlight: ['<mark>', '</mark>'],
};

const signs = (bold: string, italic: string) => ({
  ...tagSigns,
  bold: [bold, bold] as [string, string],
  italic: [italic, italic] as [string, string],
  strike: ['~~', '~~'] as [string, string],
});

const onlyTags: Style['signs'] = {
  ...tagSigns,
  bold: ['<b>', '</b>'],
  italic: ['<i>', '</i>'],
  strike: ['<s>', '</s>'],
};

const STYLES: Style[] = [
  { escape: 0, signs: signs('**', '*') },
  { escape: 1, signs: signs('**', '*') },
  { escape: 1, signs: signs('**', '_') },
  { escape: 1, signs: onlyTags },
  { escape: 2, signs: onlyTags },
];

const LISTS = ['bulletList', 'orderedList'];
const PLACEHOLDER_LIKE = /^[ \t]*\[\[/m;
const SAFE_LINK = /^(https?:\/\/|mailto:|tel:|\/|#)/i;

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  shy: '­',
  ndash: '–',
  mdash: '—',
  hellip: '…',
  laquo: '«',
  raquo: '»',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  bdquo: '„',
  euro: '€',
  auml: 'ä',
  ouml: 'ö',
  uuml: 'ü',
  Auml: 'Ä',
  Ouml: 'Ö',
  Uuml: 'Ü',
};

const decode = (value: string) =>
  value.replace(
    /&(?:#(\d{1,7})|#x([\da-f]{1,6})|([a-z]{2,8}));/gi,
    (entity, decimal, hex, name) => {
      const code = decimal ? Number(decimal) : parseInt(hex, 16);

      return (
        name ? (ENTITIES[name] ?? entity)
        : code > 0 && code <= 0x10ffff ? String.fromCodePoint(code)
        : entity
      );
    }
  );

const sameMarks = (a: RichTextMark[], b: RichTextMark[]) =>
  JSON.stringify(a) === JSON.stringify(b);

const visibleMarks = (marks: RichTextMark[] = []): RichTextMark[] =>
  MARKS.flatMap(type => {
    const mark = marks.find(mark => mark.type === type);

    return (
      !mark ? []
      : type === 'link' ? [{ type, attrs: { href: mark.attrs?.['href'] } }]
      : [{ type }]
    );
  });

const withoutSpacesAtEnd = (text: string) => {
  let end = text.length;

  while (end && ' \t'.includes(text[end - 1])) {
    end--;
  }

  return text.slice(0, end);
};

const inOneLine = (text: string) => {
  const lines = text.split('\n');

  return lines
    .map((line, index) => {
      const started = index ? line.trimStart() : line;

      return index < lines.length - 1 ? started.trimEnd() : started;
    })
    .filter((line, index) => line || !index || index === lines.length - 1)
    .join(' ');
};

const inlineRuns = (content: RichTextNode[]): Run[] => {
  const runs: Run[] = [];
  const push = (text: string, marks: RichTextMark[]) => {
    const last = runs.at(-1);

    if (!text) {
      return;
    }

    if (last && last !== 'break' && sameMarks(last.marks, marks)) {
      last.text += text;
    } else {
      runs.push({ text, marks });
    }
  };

  for (const node of content) {
    if (node.type === 'hardBreak') {
      runs.push('break');
      continue;
    }

    const text = (node.text ?? '').replace(/[\r\n]+/g, ' ');
    const marks = visibleMarks(node.marks);

    if (marks.some(({ type }) => type === 'code')) {
      push(text, marks);
      continue;
    }

    const inner = text.trim();
    const start = text.length - text.trimStart().length;

    push(inner ? text.slice(0, start) : text, []);
    push(inner, marks);
    push(inner ? text.slice(start + inner.length) : '', []);
  }

  const trimmed = runs.filter((run, index) => {
    const beside = [runs[index - 1], runs[index + 1]];

    return (
      run === 'break' ||
      run.text.trim() !== '' ||
      !beside.some(other => other === undefined || other === 'break')
    );
  });

  while (trimmed.at(-1) === 'break') {
    trimmed.pop();
  }

  return trimmed
    .map((run, index) => {
      if (run === 'break') {
        return run;
      }

      const starts = index === 0 || trimmed[index - 1] === 'break';
      const ends =
        index === trimmed.length - 1 || trimmed[index + 1] === 'break';
      const text = starts ? run.text.replace(/^[ \t]+/, '') : run.text;

      return { ...run, text: ends ? withoutSpacesAtEnd(text) : text };
    })
    .filter(run => run === 'break' || run.text);
};

const isInline = ({ type }: RichTextNode) =>
  type === 'text' || type === 'hardBreak';

const setAttributes = (attrs: Record<string, unknown>) => {
  const given = Object.entries(attrs).filter(([, value]) => value != null);

  return given.length ? { attrs: Object.fromEntries(given) } : {};
};

export function canonical(node: RichTextNode): RichTextNode {
  const { type, attrs = {}, content = [] } = node;

  switch (type) {
    case 'codeBlock':
      return {
        type,
        ...setAttributes({ language: attrs['language'] || null }),
        content: [{ type: 'text', text: plainText(node) }],
      };

    case 'orderedList':
      return {
        type,
        ...setAttributes({
          start: attrs['start'] === 1 ? null : attrs['start'],
        }),
        content: content.map(canonical),
      };

    case 'tableCell':
    case 'tableHeader':
      return {
        type,
        ...setAttributes({
          colspan: attrs['colspan'] === 1 ? null : attrs['colspan'],
          rowspan: attrs['rowspan'] === 1 ? null : attrs['rowspan'],
        }),
        content: content.map(canonical),
      };

    case 'heading':
    case 'paragraph':
      return {
        type,
        ...setAttributes({ level: type === 'heading' ? attrs['level'] : null }),
        content:
          content.every(isInline) ?
            inlineRuns(content).map(run =>
              run === 'break' ?
                { type: 'hardBreak' }
              : {
                  type: 'text',
                  text: run.text,
                  ...(run.marks.length && { marks: run.marks }),
                }
            )
          : content.map(canonical),
      };

    default:
      return {
        type,
        ...(content.length && { content: content.map(canonical) }),
      };
  }
}

export const plainText = (node: RichTextNode): string =>
  node.type === 'text' ? (node.text ?? '')
  : node.type === 'hardBreak' ? ' '
  : (node.content ?? [])
      .map(plainText)
      .join((node.content ?? []).every(isInline) ? '' : ' ');

const escapeText = (text: string, level: Style['escape']) =>
  level === 0 ? text
  : level === 1 ? text.replace(/[\\`*_[\]<>~|&]/g, '\\$&')
  : text.replace(/[!-/:-@[-`{-~]/g, '\\$&');

const escapeLineStart = (text: string, level: Style['escape']) =>
  level === 0 ? text : (
    text.replace(/^([#>+\-=])/, '\\$1').replace(/^(\d{1,9})([.)])/, '$1\\$2')
  );

const longestTicks = (text: string) =>
  [...text.matchAll(/`+/g)].reduce(
    (longest, [{ length }]) => Math.max(longest, length),
    0
  );

const codeSpan = (text: string) => {
  const fence = '`'.repeat(longestTicks(text) + 1);
  const gap = /^[` ]|[` ]$/.test(text) ? ' ' : '';

  return `${fence}${gap}${text}${gap}${fence}`;
};

const linkTarget = (href: unknown) => {
  const target = String(href ?? '');

  return /[\s()<>]/.test(target) ?
      `<${target.replace(/[<>\s]/g, encodeURIComponent)}>`
    : target;
};

const writeRuns = (runs: Run[], depth: number, style: Style): string => {
  let written = '';
  let rest = runs;

  while (rest.length) {
    const [first] = rest;

    if (first === 'break') {
      written += '\\\n';
      rest = rest.slice(1);
      continue;
    }

    const lengthOf = (mark: RichTextMark) => {
      const end = rest.findIndex(
        run =>
          run === 'break' ||
          !run.marks.some(other => sameMarks([other], [mark]))
      );

      return end === -1 ? rest.length : end;
    };
    const open = first.marks
      .filter(({ type }) => type !== 'code')
      .map(mark => ({ mark, length: lengthOf(mark) }))
      .sort((a, b) => b.length - a.length)[0];

    if (!open) {
      written +=
        first.marks.length ?
          codeSpan(first.text)
        : escapeText(first.text, style.escape);
      rest = rest.slice(1);
      continue;
    }

    const inner = writeRuns(
      rest.slice(0, open.length).map(run =>
        run === 'break' ? run : (
          {
            ...run,
            marks: run.marks.filter(mark => !sameMarks([mark], [open.mark])),
          }
        )
      ),
      depth + 1,
      style
    );
    const [before, after] =
      open.mark.type === 'link' ?
        ['[', `](${linkTarget(open.mark.attrs?.['href'])})`]
      : style.signs[open.mark.type];

    written += `${before}${inner}${after}`;
    rest = rest.slice(open.length);
  }

  return written;
};

const writeInline = ({ content = [] }: RichTextNode, style: Style) =>
  writeRuns(inlineRuns(content), 0, style)
    .split('\n')
    .map(line => escapeLineStart(line, style.escape))
    .join('\n');

const indent = (text: string, width: number) =>
  text
    .split('\n')
    .map((line, index) => (index && line ? ' '.repeat(width) + line : line))
    .join('\n');

const writeAll = (nodes: RichTextNode[], style: Style, gap = '\n\n') => {
  const parts = nodes.map(node => write(node, style));

  return parts.includes(null) ? null : joinNodes(nodes, parts as string[], gap);
};

const writeTable = ({ content: rows = [] }: RichTextNode, style: Style) => {
  const lines = rows.map(({ content: cells = [] }, index) =>
    cells.map(({ type, attrs, content = [] }) =>
      (
        type !== (index ? 'tableCell' : 'tableHeader') ||
        attrs ||
        content.length > 1 ||
        content.some(
          ({ type, content = [] }) =>
            type !== 'paragraph' ||
            content.some(({ type }) => type === 'hardBreak')
        )
      ) ?
        null
      : content
          .map(paragraph => writeInline(paragraph, style))
          .join('')
          .replace(/(?<!\\)\|/g, '\\|')
    )
  );
  const [header] = lines;

  return (
      !header?.length ||
        lines.some(
          cells => cells.includes(null) || cells.length !== header.length
        )
    ) ?
      null
    : [header, header.map(() => '---'), ...lines.slice(1)]
        .map(cells => `| ${cells.join(' | ')} |`)
        .join('\n');
};

const write = (node: RichTextNode, style: Style): string | null => {
  const { type, attrs = {}, content = [] } = node;

  switch (type) {
    case 'paragraph':
      return content.every(isInline) ? writeInline(node, style) : null;

    case 'heading':
      return content.every(isInline) ?
          `${'#'.repeat(Number(attrs['level'] ?? 1))} ${writeInline(node, style)}`
        : null;

    case 'bulletList':
    case 'orderedList': {
      const isTight = content.every(
        ({ content = [] }) =>
          content.filter(({ type }) => !LISTS.includes(type)).length <= 1
      );
      const items = content.map((item, index) => {
        const marker =
          type === 'bulletList' ? '- ' : (
            `${Number(attrs['start'] ?? 1) + index}. `
          );
        const text = writeAll(
          item.content ?? [],
          style,
          isTight ? '\n' : '\n\n'
        );

        return text === null ? null : `${marker}${indent(text, marker.length)}`;
      });

      return items.includes(null) ? null : items.join(isTight ? '\n' : '\n\n');
    }

    case 'blockquote':
      return (
        writeAll(content, style)
          ?.split('\n')
          .map(line => (line ? `> ${line}` : '>'))
          .join('\n') ?? null
      );

    case 'codeBlock': {
      const code = plainText(node);
      const fence = '`'.repeat(Math.max(2, longestTicks(code)) + 1);

      return `${fence}${attrs['language'] ?? ''}\n${code}\n${fence}`;
    }

    case 'horizontalRule':
      return '---';

    case 'table':
      return writeTable(node, style);

    default:
      return null;
  }
};

export const joinNodes = (
  nodes: RichTextNode[],
  parts: string[],
  gap = '\n\n'
) =>
  parts.reduce(
    (text, part, index) =>
      index === 0 ? part
      : (
        nodes[index].type === nodes[index - 1].type &&
        !['paragraph', 'heading'].includes(nodes[index].type)
      ) ?
        `${text}\n\n<!-- -->\n\n${part}`
      : `${text}${gap}${part}`,
    ''
  );

export const isEmpty = (node: RichTextNode) =>
  ['paragraph', 'heading'].includes(node.type) &&
  !canonical(node).content?.length;

export function markdownOf(node: RichTextNode): string | null {
  if (isEmpty(node)) {
    return '';
  }

  const wanted = JSON.stringify(canonical(node));

  for (const style of STYLES) {
    const markdown = write(canonical(node), style);

    if (markdown === null) {
      return null;
    }

    if (PLACEHOLDER_LIKE.test(markdown)) {
      continue;
    }

    try {
      const read = nodesOf(markdown);

      if (read.length === 1 && JSON.stringify(canonical(read[0])) === wanted) {
        return markdown;
      }
    } catch (error) {
      if (!(error instanceof MarkdownRefused)) {
        throw error;
      }
    }
  }

  return null;
}

const isOnlyComments = (html: string) => {
  let rest = html.trim();

  while (rest.startsWith('<!--')) {
    const end = rest.indexOf('-->', 4);

    if (end === -1) {
      return false;
    }

    rest = rest.slice(end + 3).trimStart();
  }

  return rest === '';
};

const checkedLink = (href: string) => {
  const target = decode(href).trim();

  if (!SAFE_LINK.test(target)) {
    throw new MarkdownRefused(
      `The link "${target.slice(0, 100)}" is not possible. Use an address with https://, mailto:, tel:, / or #.`
    );
  }

  return target;
};

const readInline = (tokens: Token[]): RichTextNode[] => {
  const nodes: RichTextNode[] = [];
  const open: RichTextMark[] = [];

  const add = (text: string, marks: RichTextMark[]) => {
    const all = [...open, ...marks];
    const last = nodes.at(-1);

    if (last?.type === 'text' && sameMarks(last.marks ?? [], all)) {
      last.text += text;
    } else if (text) {
      nodes.push({ type: 'text', text, ...(all.length && { marks: all }) });
    }
  };

  const read = (tokens: Token[], marks: RichTextMark[]) => {
    for (const token of tokens) {
      switch (token.type) {
        case 'text': {
          const { tokens } = token as Tokens.Text;

          if (tokens?.length) {
            read(tokens, marks);
          } else {
            add(inOneLine(decode(token.raw)), marks);
          }
          break;
        }

        case 'escape':
          add((token as Tokens.Escape).text, marks);
          break;

        case 'strong':
          read((token as Tokens.Strong).tokens, [...marks, { type: 'bold' }]);
          break;

        case 'em':
          read((token as Tokens.Em).tokens, [...marks, { type: 'italic' }]);
          break;

        case 'del':
          read((token as Tokens.Del).tokens, [...marks, { type: 'strike' }]);
          break;

        case 'codespan':
          add((token as Tokens.Codespan).text, [...marks, { type: 'code' }]);
          break;

        case 'br':
          nodes.push({ type: 'hardBreak' });
          break;

        case 'link': {
          const { href, tokens } = token as Tokens.Link;

          read(tokens, [
            ...marks,
            { type: 'link', attrs: { href: checkedLink(href) } },
          ]);
          break;
        }

        case 'image':
          throw new MarkdownRefused(
            'An image needs a line of its own, and it has to be in the library: ![caption](image:…). Find its id with search and type: image.'
          );

        case 'html': {
          const [, closes, name] =
            token.raw.trim().match(/^<(\/?)([a-z]+)\s*\/?>$/i) ?? [];
          const tag = name?.toLowerCase();
          const type = tag && TAGS[tag];

          if (tag === 'br') {
            nodes.push({ type: 'hardBreak' });
          } else if (type && closes) {
            const index = open.findLastIndex(mark => mark.type === type);

            if (index !== -1) {
              open.splice(index, 1);
            }
          } else if (type) {
            open.push({ type });
          } else if (!isOnlyComments(token.raw)) {
            throw new MarkdownRefused(
              `HTML such as ${token.raw.trim().slice(0, 60)} is not possible in the text. Use Markdown only.`
            );
          }
          break;
        }

        default:
          throw new MarkdownRefused(
            `"${token.raw.slice(0, 60)}" is not possible in the text.`
          );
      }
    }
  };

  read(tokens, []);

  return nodes;
};

const paragraph = (tokens: Token[] | undefined): RichTextNode => {
  const content = readInline(tokens ?? []);

  return { type: 'paragraph', ...(content.length && { content }) };
};

const readCell =
  (type: string) =>
  ({ tokens }: Tokens.TableCell): RichTextNode => ({
    type,
    attrs: { colspan: 1, rowspan: 1, colwidth: null },
    content: [paragraph(tokens)],
  });

const readBlocks = (tokens: Token[]): RichTextNode[] =>
  tokens.flatMap((token): RichTextNode[] => {
    switch (token.type) {
      case 'space':
      case 'def':
        return [];

      case 'paragraph':
      case 'text':
        return [
          paragraph(
            (token as Tokens.Paragraph | Tokens.Text).tokens ?? [token]
          ),
        ];

      case 'heading': {
        const { depth, tokens } = token as Tokens.Heading;
        const content = readInline(tokens);
        const id = slugify(content.map(plainText).join(''));

        return [
          {
            type: 'heading',
            attrs: { level: depth, ...(id && { id }) },
            ...(content.length && { content }),
          },
        ];
      }

      case 'list': {
        const { ordered, start, items } = token as Tokens.List;

        return [
          {
            type: ordered ? 'orderedList' : 'bulletList',
            ...(ordered &&
              Number(start) !== 1 && { attrs: { start: Number(start) } }),
            content: items.map(({ tokens, task, checked }) => {
              const content = readBlocks(tokens);

              if (task && content[0]?.type === 'paragraph') {
                content[0].content = [
                  { type: 'text', text: checked ? '[x] ' : '[ ] ' },
                  ...(content[0].content ?? []),
                ];
              }

              return {
                type: 'listItem',
                content: content.length ? content : [{ type: 'paragraph' }],
              };
            }),
          },
        ];
      }

      case 'blockquote':
        return [
          {
            type: 'blockquote',
            content: readBlocks((token as Tokens.Blockquote).tokens),
          },
        ];

      case 'code': {
        const { text, lang } = token as Tokens.Code;

        return [
          {
            type: 'codeBlock',
            ...(lang && { attrs: { language: lang } }),
            ...(text && { content: [{ type: 'text', text }] }),
          },
        ];
      }

      case 'hr':
        return [{ type: 'horizontalRule' }];

      case 'table': {
        const { header, rows } = token as Tokens.Table;

        return [
          {
            type: 'table',
            content: [
              {
                type: 'tableRow',
                content: header.map(readCell('tableHeader')),
              },
              ...rows.map(cells => ({
                type: 'tableRow',
                content: cells.map(readCell('tableCell')),
              })),
            ],
          },
        ];
      }

      case 'html':
        return isOnlyComments(token.raw) ? [] : [paragraph([token])];

      default:
        throw new MarkdownRefused(
          `"${token.raw.slice(0, 60)}" is not possible in the text.`
        );
    }
  });

export const topBlocks = (markdown: string) =>
  new Lexer({ gfm: true })
    .blockTokens(markdown, [])
    .map(({ type, raw }) => ({ type, raw }));

export const plainOf = (markdown: string) =>
  plainText(paragraph(Lexer.lexInline(markdown, { gfm: true })))
    .replace(/\s+/g, ' ')
    .trim();

export const nodesOf = (markdown: string): RichTextNode[] => {
  try {
    return readBlocks(new Lexer({ gfm: true }).lex(markdown));
  } catch (error) {
    if (error instanceof RangeError) {
      throw new MarkdownRefused('The text is nested too deeply.');
    }

    throw error;
  }
};
