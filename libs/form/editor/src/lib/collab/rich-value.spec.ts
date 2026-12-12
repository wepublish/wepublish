import { prosemirrorJSONToYXmlFragment } from '@tiptap/y-tiptap';
import { richtextSchema } from '@wepublish/richtext/editor';
import type { RichtextJSONDocument } from '@wepublish/richtext';
import * as Y from 'yjs';

import { normalizeRich, readRich, sameRichText } from './rich-value';

const paragraph = (text: string): RichtextJSONDocument => ({
  type: 'doc',
  attrs: undefined,
  content: [
    {
      type: 'paragraph',
      attrs: {},
      content: [{ type: 'text', attrs: undefined, text }],
    },
  ],
});

const fragmentOf = (value: unknown) => {
  const doc = new Y.Doc();
  const fragment = doc.getXmlFragment('rich');

  prosemirrorJSONToYXmlFragment(richtextSchema(), value, fragment);

  return fragment;
};

describe('rich values', () => {
  it('treats trailing blank paragraphs and missing default attributes as the same text', () => {
    const withTrail = {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          attrs: { textAlign: null },
          content: [{ type: 'text', text: 'Hallo' }],
        },
        { type: 'paragraph' },
        { type: 'paragraph', attrs: { textAlign: null } },
      ],
    };

    expect(sameRichText(paragraph('Hallo'), withTrail)).toBe(true);
    expect(sameRichText(paragraph('Hallo'), paragraph('Hallo!'))).toBe(false);
    expect(
      sameRichText(null, { type: 'doc', content: [{ type: 'paragraph' }] })
    ).toBe(true);
    expect(sameRichText(null, paragraph('Hallo'))).toBe(false);
  });

  it('turns null into a document with one paragraph and appends a paragraph after other blocks', () => {
    expect(normalizeRich(null)).toEqual({
      type: 'doc',
      content: [{ type: 'paragraph' }],
    });
    expect(
      normalizeRich({
        type: 'doc',
        content: [
          {
            type: 'heading',
            attrs: { level: 2 },
            content: [{ type: 'text', text: 'Titel' }],
          },
        ],
      }).content?.map(node => node.type)
    ).toEqual(['heading', 'paragraph']);
    expect(normalizeRich(paragraph('Hallo'))).toEqual(paragraph('Hallo'));
  });

  it('reads back the baseline object itself when the content is the same', () => {
    const baseline = paragraph('Hallo');

    expect(readRich(fragmentOf(normalizeRich(baseline)), baseline)).toBe(
      baseline
    );
  });

  it('reads an edited document as its json', () => {
    const read = readRich(fragmentOf(paragraph('Neu')), paragraph('Alt'));

    expect(sameRichText(read, paragraph('Neu'))).toBe(true);
  });

  it('reads an empty document as null', () => {
    expect(
      readRich(fragmentOf(normalizeRich(null)), paragraph('Alt'))
    ).toBeNull();
  });
});
