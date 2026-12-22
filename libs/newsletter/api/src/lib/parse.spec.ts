import {
  newIssueDocument,
  NewsletterDocument,
} from '@wepublish/newsletter/email';
import { BLOCK_TYPES, NEWSLETTER_DOCUMENT_FORMAT } from './document-format';
import { DocumentError, parseDocument, parseSubmittedDocument } from './parse';

const EVERY_BLOCK: NewsletterDocument = {
  preheader: 'Vorschau',
  blocks: [
    { type: 'image', alt: 'Logo', href: 'https://example.com', gutter: 'none' },
    { type: 'meta', left: 'Newsletter', right: '13.8.2026' },
    { type: 'heading', text: 'Titel' },
    { type: 'text', gutter: 'intro', paragraphs: ['**Fett**', '- Liste'] },
    { type: 'button', label: 'Weiter', href: 'https://example.com' },
    { type: 'panel', title: 'Gewusst?', paragraphs: ['Text'] },
    { type: 'rubric', name: 'Solar' },
    { type: 'teaser', variant: 'big', articleId: 'article-1' },
    { type: 'divider' },
    { type: 'teaser', variant: 'short', articleId: 'article-2' },
    { type: 'footer', title: 'Fusszeile', lines: ['Redaktion'] },
  ],
};

const withBlocks = (...blocks: unknown[]) => ({ preheader: '', blocks });

describe('parseDocument', () => {
  it('accepts every block type', () => {
    const types = (document: { blocks: { type: string }[] }) =>
      document.blocks.map(block => block.type);

    expect(types(parseDocument(EVERY_BLOCK))).toEqual(types(EVERY_BLOCK));
  });

  it('accepts the document a new issue starts from', () => {
    expect(parseDocument(newIssueDocument('Ausgabe 1'))).toEqual(
      newIssueDocument('Ausgabe 1')
    );
  });

  it('refuses a javascript: link inside prose', () => {
    expect(() =>
      parseDocument(
        withBlocks({ type: 'text', paragraphs: ['[x](javascript:alert(1))'] })
      )
    ).toThrow(DocumentError);
  });

  it('lets a mailto: link through inside prose', () => {
    const paragraph =
      'Ihre Meinung an [info@ee-news.ch](mailto:info@ee-news.ch) mitteilen.';

    expect(
      parseDocument(withBlocks({ type: 'text', paragraphs: [paragraph] }))
        .blocks[0]
    ).toMatchObject({ paragraphs: [paragraph] });
  });

  it('lets a mailto: link through as a button target', () => {
    expect(
      parseDocument(
        withBlocks({
          type: 'button',
          label: 'Schreiben Sie uns',
          href: 'mailto:info@ee-news.ch',
        })
      ).blocks[0]
    ).toMatchObject({ href: 'mailto:info@ee-news.ch' });
  });

  it('refuses a mailto: link without an address', () => {
    expect(() =>
      parseDocument(withBlocks({ type: 'text', paragraphs: ['[x](mailto:)'] }))
    ).toThrow('muss eine E-Mail-Adresse enthalten');
  });

  it('names mailto: among the allowed schemes when refusing a link', () => {
    expect(() =>
      parseDocument(
        withBlocks({ type: 'text', paragraphs: ['[x](ftp://a.b)'] })
      )
    ).toThrow('muss mit http://, https:// oder mailto: beginnen');
  });

  it('lets merge tags through as link targets', () => {
    expect(
      parseDocument(
        withBlocks({ type: 'button', label: 'Abmelden', href: '*|UNSUB|*' })
      ).blocks[0]
    ).toMatchObject({ href: '*|UNSUB|*' });
  });

  it('refuses an unknown block type', () => {
    expect(() => parseDocument(withBlocks({ type: 'video' }))).toThrow(
      'ist unbekannt ("video")'
    );
  });

  it('names every allowed block type when refusing an unknown one', () => {
    expect(() => parseDocument(withBlocks({ type: 'video' }))).toThrow(
      'Block 1.type ist unbekannt ("video") — erlaubt: heading, text, rubric, teaser, image, button, panel, meta, divider, footer.'
    );
  });

  it('refuses a block type that is only a property of every object', () => {
    expect(() => parseDocument(withBlocks({ type: 'constructor' }))).toThrow(
      'ist unbekannt ("constructor")'
    );
  });

  it('says a missing block type is missing and names the allowed ones', () => {
    expect(() => parseDocument(withBlocks({ text: 'Titel' }))).toThrow(
      'Block 1.type fehlt — erlaubt: heading, text,'
    );
  });

  it('says a missing teaser variant is missing and which values are allowed', () => {
    expect(() =>
      parseDocument(withBlocks({ type: 'teaser', articleId: 'article-1' }))
    ).toThrow('Block 1.variant fehlt — muss "big" oder "short" sein.');
  });

  it('says a missing text field is missing rather than of the wrong kind', () => {
    expect(() => parseDocument(withBlocks({ type: 'heading' }))).toThrow(
      'Block 1.text fehlt.'
    );
  });

  it('keeps an image block without an image', () => {
    expect(
      parseDocument(withBlocks({ type: 'image', imageId: '', alt: 'Logo' }))
        .blocks[0]
    ).toEqual({ type: 'image', imageId: undefined, alt: 'Logo' });
  });

  it('stores the image id and never a url', () => {
    expect(
      parseDocument(
        withBlocks({
          type: 'panel',
          title: 'Gewusst?',
          paragraphs: [],
          imageId: 'image-1',
          imageUrl: 'https://evil.example.com',
        })
      ).blocks[0]
    ).toEqual({
      type: 'panel',
      title: 'Gewusst?',
      paragraphs: [],
      imageId: 'image-1',
    });
  });

  it('drops a half-chosen condition', () => {
    expect(
      parseDocument(
        withBlocks({
          type: 'divider',
          condition: { field: 'FNAME', operator: 'is', value: '' },
        })
      ).blocks[0].condition
    ).toBeUndefined();
  });

  it('refuses a delimiter inside a condition value', () => {
    expect(() =>
      parseDocument(
        withBlocks({
          type: 'divider',
          condition: { field: 'FNAME', operator: 'is', value: 'a|b' },
        })
      )
    ).toThrow(DocumentError);
  });

  it('refuses a condition value renderToStaticMarkup would escape', () => {
    expect(() =>
      parseDocument(
        withBlocks({
          type: 'divider',
          condition: { field: 'FNAME', operator: 'is', value: 'A & B' },
        })
      )
    ).toThrow(DocumentError);
  });

  it('refuses an interest name renderToStaticMarkup would escape', () => {
    expect(() =>
      parseDocument(
        withBlocks({
          type: 'divider',
          condition: {
            kind: 'interest',
            field: 'Marketing & Sales',
            operator: 'is',
            value: 'VIP',
          },
        })
      )
    ).toThrow(DocumentError);
  });

  it('refuses a conditional footer', () => {
    expect(() =>
      parseDocument(
        withBlocks({
          type: 'footer',
          title: '',
          lines: [],
          condition: { field: 'FNAME', operator: 'is', value: 'Bob' },
        })
      )
    ).toThrow('ist in der Fusszeile nicht möglich');
  });

  it('refuses a second footer', () => {
    const footer = { type: 'footer', title: '', lines: [] };

    expect(() => parseDocument(withBlocks(footer, footer))).toThrow(
      'darf höchstens eine Fusszeile enthalten'
    );
  });

  it('still reads a stored document without blocks', () => {
    expect(parseDocument(withBlocks()).blocks).toEqual([]);
  });
});

describe('parseSubmittedDocument', () => {
  it('refuses a document without blocks and says how to keep the stored one', () => {
    expect(() => parseSubmittedDocument(withBlocks())).toThrow(
      'Ungültiges Dokument: Dokument.blocks ist leer — die Fusszeile muss bleiben. Um nur den Titel zu ändern, document weglassen.'
    );
  });

  it('accepts an issue that is down to its footer', () => {
    expect(
      parseSubmittedDocument(
        withBlocks({ type: 'footer', title: '', lines: [] })
      ).blocks
    ).toHaveLength(1);
  });
});

describe('NEWSLETTER_DOCUMENT_FORMAT', () => {
  const accepted = [...new Set(EVERY_BLOCK.blocks.map(block => block.type))];

  it('describes exactly the block types parseDocument accepts', () => {
    expect([...BLOCK_TYPES].sort()).toEqual([...accepted].sort());
  });

  it.each(accepted)('describes the fields of a %s block', type => {
    expect(NEWSLETTER_DOCUMENT_FORMAT).toContain(`\n- ${type}: `);
  });

  it('names the allowed values of gutter, condition and teaser variant', () => {
    for (const value of [
      '"article"',
      '"intro"',
      '"none"',
      '"field"',
      '"interest"',
      '"is"',
      '"not"',
      '"big"',
      '"short"',
    ]) {
      expect(NEWSLETTER_DOCUMENT_FORMAT).toContain(value);
    }
  });

  it('offers list items only where they are drawn as a list', () => {
    expect(NEWSLETTER_DOCUMENT_FORMAT).toContain(
      'in paragraphs and lines, "- " at the start of a string makes it a list item'
    );
    expect(NEWSLETTER_DOCUMENT_FORMAT).not.toMatch(/legal[^;\n]*"- "/);
  });

  it('marks every block field that may be left out as optional', () => {
    expect(NEWSLETTER_DOCUMENT_FORMAT).toContain(
      'fields not marked optional are required'
    );

    for (const field of [
      'alt (alt text; optional)',
      'left, right (max 100 each; optional)',
      'title (max 200; optional)',
      'lines (list of strings; optional)',
    ]) {
      expect(NEWSLETTER_DOCUMENT_FORMAT).toContain(field);
    }
  });

  it('accepts a block with only the fields not marked optional', () => {
    expect(
      parseDocument(
        withBlocks({ type: 'image' }, { type: 'meta' }, { type: 'footer' })
      ).blocks
    ).toHaveLength(3);
  });
});
