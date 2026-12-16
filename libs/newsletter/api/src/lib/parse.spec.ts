import {
  newIssueDocument,
  NewsletterDocument,
} from '@wepublish/newsletter/email';
import { DocumentError, parseDocument } from './parse';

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

  it('takes a list condition by the list id', () => {
    expect(
      parseDocument(
        withBlocks({
          type: 'divider',
          condition: {
            kind: 'list',
            operator: 'not',
            value: '0190F5A2-B3C4-4D5E-8F6A-7B8C9D0E1F2A',
          },
        })
      ).blocks[0].condition
    ).toEqual({
      kind: 'list',
      field: '',
      operator: 'not',
      value: '0190f5a2-b3c4-4d5e-8f6a-7b8c9d0e1f2a',
    });
  });

  it('drops a list condition without a list', () => {
    expect(
      parseDocument(
        withBlocks({
          type: 'divider',
          condition: { kind: 'list', operator: 'is', value: '' },
        })
      ).blocks[0].condition
    ).toBeUndefined();
  });

  it('refuses a list condition that names no list id', () => {
    expect(() =>
      parseDocument(
        withBlocks({
          type: 'divider',
          condition: { kind: 'list', operator: 'is', value: 'Morgenpost' },
        })
      )
    ).toThrow('muss die ID einer Liste sein');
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
});
