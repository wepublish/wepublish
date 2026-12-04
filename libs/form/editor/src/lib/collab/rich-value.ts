import { yXmlFragmentToProseMirrorRootNode } from '@tiptap/y-tiptap';
import type {
  RichtextElements,
  RichtextJSONDocument,
} from '@wepublish/richtext';
import { richtextSchema } from '@wepublish/richtext/editor';
import { equals } from 'ramda';
import type * as Y from 'yjs';

type RichNode = { type?: string; content?: RichNode[] };

const EMPTY_DOCUMENT = {
  type: 'doc',
  content: [],
} as unknown as RichtextJSONDocument;

const EMPTY_PARAGRAPH = { type: 'paragraph' } as RichtextElements;

export const isBlankParagraph = (node: RichtextElements) =>
  node.type === 'paragraph' && !node.content?.length;

export const isEmptyDocument = (document: RichtextJSONDocument) =>
  (document.content ?? []).every(isBlankParagraph);

const isDocument = (value: unknown): value is RichtextJSONDocument =>
  typeof value === 'object' &&
  value !== null &&
  (value as RichNode).type === 'doc';

export function normalizeRich(value: unknown): RichtextJSONDocument {
  const document: RichtextJSONDocument =
    isDocument(value) ? value : EMPTY_DOCUMENT;
  const content = document.content ?? [];

  return content.at(-1)?.type === 'paragraph' ?
      document
    : { ...document, content: [...content, EMPTY_PARAGRAPH] };
}

const canonical = (value: unknown) => {
  const json = richtextSchema()
    .nodeFromJSON(normalizeRich(value))
    .toJSON() as RichNode;
  const content = [...(json.content ?? [])];

  while (
    content.length > 0 &&
    isBlankParagraph(content[content.length - 1] as RichtextElements)
  ) {
    content.pop();
  }

  return { ...json, content };
};

export function canonicalRich(value: unknown): string | null {
  try {
    return JSON.stringify(canonical(value));
  } catch {
    return null;
  }
}

export function sameRichText(a: unknown, b: unknown): boolean {
  try {
    return equals(canonical(a), canonical(b));
  } catch {
    return false;
  }
}

export function readRich(
  fragment: Y.XmlFragment,
  baseline: unknown
): RichtextJSONDocument | null {
  const json = yXmlFragmentToProseMirrorRootNode(
    fragment,
    richtextSchema()
  ).toJSON() as RichtextJSONDocument;

  if (isEmptyDocument(json)) {
    return null;
  }

  return sameRichText(json, baseline) ?
      (baseline as RichtextJSONDocument)
    : json;
}
