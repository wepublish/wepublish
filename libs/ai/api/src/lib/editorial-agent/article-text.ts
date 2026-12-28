export type ReviewBlock = {
  index: number;
  type: string;
  text: string;
};

export type ReviewDocument = {
  preTitle?: string | null;
  title?: string | null;
  lead?: string | null;
  authors: string[];
  blocks: ReviewBlock[];
};

type RichTextNode = {
  type?: unknown;
  text?: unknown;
  content?: unknown;
};

type StoredBlock = Record<string, unknown>;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);

const text = (value: unknown) =>
  typeof value === 'string' ? value.trim() : '';

const labelled = (label: string, value: unknown) => {
  const content = text(value);

  return content ? `${label}: ${content}` : '';
};

const joinParts = (parts: string[], separator: string) =>
  parts.filter(Boolean).join(separator);

const childrenOf = (node: RichTextNode): RichTextNode[] =>
  Array.isArray(node.content) ? node.content.filter(isRecord) : [];

const inlineText = (node: RichTextNode): string => {
  if (typeof node.text === 'string') {
    return node.text;
  }

  if (node.type === 'hardBreak') {
    return '\n';
  }

  return childrenOf(node).map(inlineText).join('');
};

const LIST_TYPES = ['bulletList', 'orderedList'];

const richTextNode = (node: RichTextNode): string => {
  if (typeof node.type === 'string' && LIST_TYPES.includes(node.type)) {
    return joinParts(
      childrenOf(node).map(item => {
        const content = joinParts(childrenOf(item).map(richTextNode), '\n');

        return content ? `- ${content}` : '';
      }),
      '\n'
    );
  }

  const children = childrenOf(node);
  const hasBlockChildren = children.some(
    child => typeof child.text !== 'string' && childrenOf(child).length > 0
  );

  if (hasBlockChildren) {
    return joinParts(children.map(richTextNode), '\n\n');
  }

  return inlineText(node).trim();
};

const richText = (value: unknown): string => {
  if (!isRecord(value)) {
    return '';
  }

  return joinParts(childrenOf(value).map(richTextNode), '\n\n');
};

const items = (value: unknown): StoredBlock[] =>
  Array.isArray(value) ? value.filter(isRecord) : [];

const blockText = (block: StoredBlock): string => {
  if (block['disabled'] === true) {
    return '';
  }

  switch (block['type']) {
    case 'title':
      return joinParts(
        [
          labelled('Dachzeile', block['preTitle']),
          labelled('Titel', block['title']),
          labelled('Lead', block['lead']),
        ],
        '\n'
      );
    case 'richText':
      return richText(block['richText']);
    case 'quote':
      return joinParts(
        [
          labelled('Zitat', block['quote']),
          text(block['quote']) ? labelled('Zitiert', block['author']) : '',
        ],
        '\n'
      );
    case 'image':
      return labelled('Bildlegende', block['caption']);
    case 'imageGallery':
      return joinParts(
        items(block['images']).map(image =>
          labelled('Bildlegende', image['caption'])
        ),
        '\n'
      );
    case 'listicle':
      return joinParts(
        items(block['items']).map(item =>
          joinParts([text(item['title']), richText(item['richText'])], '\n\n')
        ),
        '\n\n'
      );
    case 'linkPageBreak':
      return joinParts(
        [
          text(block['text']),
          richText(block['richText']),
          text(block['linkText']),
        ],
        '\n\n'
      );
    case 'flexBlock':
      return joinParts(
        items(block['blocks']).map(({ block: nested }) =>
          isRecord(nested) ? blockText(nested) : ''
        ),
        '\n\n'
      );
    default:
      return '';
  }
};

export function toReviewBlocks(blocks: unknown): ReviewBlock[] {
  if (!Array.isArray(blocks)) {
    return [];
  }

  return blocks.flatMap((block, index) => {
    if (!isRecord(block) || typeof block['type'] !== 'string') {
      return [];
    }

    const content = blockText(block);

    return content ? [{ index, type: block['type'], text: content }] : [];
  });
}

export function renderReviewText({
  preTitle,
  title,
  lead,
  authors,
  blocks,
}: ReviewDocument): string {
  const metadata = joinParts(
    [
      labelled('Dachzeile', preTitle),
      labelled('Titel', title),
      labelled('Lead', lead),
      labelled('Autor:innen', authors.join(', ')),
    ],
    '\n'
  );

  return joinParts(
    [
      metadata,
      ...blocks.map(
        block => `[Block ${block.index} | ${block.type}]\n${block.text}`
      ),
    ],
    '\n\n'
  );
}
