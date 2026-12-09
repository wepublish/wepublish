import {
  mockBlockWithAlignment,
  mockFlexAlignment,
  mockFlexBlock,
  mockImage,
  mockImageBlock,
  mockQuoteBlock,
  mockRichTextAllNodes,
  mockRichTextBlock,
  mockRichTextParagraph,
  mockTitleBlock,
} from '@wepublish/mocks/website';
import type { RichtextJSONDocument } from '@wepublish/richtext';

import { blocksToFeedHtml } from './blocks-to-feed-html';

const richText = (text: string) =>
  mockRichTextBlock({ richText: mockRichTextParagraph(text) });

const paragraph = (
  attrs: Record<string, unknown>,
  ...content: Array<Record<string, unknown>>
) =>
  mockRichTextBlock({
    richText: {
      type: 'doc',
      content: [{ type: 'paragraph', attrs, content }],
    } as RichtextJSONDocument,
  });

const image = mockImage({
  m: 'https://media.test/800.webp',
  url: 'https://media.test/original.jpg',
  description: 'A river',
  title: null,
});

describe('blocksToFeedHtml', () => {
  it('serialises rich text', async () => {
    expect(await blocksToFeedHtml([richText('The whole body')])).toBe(
      '<p>The whole body</p>'
    );
  });

  it('serialises a title block as a subtitle with its lead', async () => {
    expect(
      await blocksToFeedHtml([
        mockTitleBlock({ title: 'Subtitle', lead: 'Its lead' }),
      ])
    ).toBe('<h2>Subtitle</h2><p>Its lead</p>');
  });

  it('leaves out an empty title lead', async () => {
    expect(
      await blocksToFeedHtml([
        mockTitleBlock({ title: 'Subtitle', lead: null }),
      ])
    ).toBe('<h2>Subtitle</h2>');
  });

  it('serialises a quote with its author', async () => {
    expect(
      await blocksToFeedHtml([
        mockQuoteBlock({ quote: 'A quote', author: 'Jane Doe' }),
      ])
    ).toBe('<blockquote><p>A quote</p><cite>Jane Doe</cite></blockquote>');
  });

  it('serialises a quote without an author', async () => {
    expect(
      await blocksToFeedHtml([
        mockQuoteBlock({ quote: 'A quote', author: null }),
      ])
    ).toBe('<blockquote><p>A quote</p></blockquote>');
  });

  it('drops a quote without text', async () => {
    expect(
      await blocksToFeedHtml([mockQuoteBlock({ quote: null, author: 'Jane' })])
    ).toBe('');
  });

  it('serialises an image with its caption, at the 800 pixel transform', async () => {
    expect(
      await blocksToFeedHtml([mockImageBlock({ image, caption: 'The river' })])
    ).toBe(
      '<figure><img src="https://media.test/800.webp" alt="A river"><figcaption>The river</figcaption></figure>'
    );
  });

  it('falls back to the original image when there is no transform', async () => {
    expect(
      await blocksToFeedHtml([
        mockImageBlock({ image: { ...image, m: null }, caption: null }),
      ])
    ).toBe(
      '<figure><img src="https://media.test/original.jpg" alt="A river"></figure>'
    );
  });

  it('keeps a caption whose image is gone', async () => {
    expect(
      await blocksToFeedHtml([mockImageBlock({ image: null, caption: 'Kept' })])
    ).toBe('<figure><figcaption>Kept</figcaption></figure>');
  });

  it('drops an image block with neither image nor caption', async () => {
    expect(
      await blocksToFeedHtml([mockImageBlock({ image: null, caption: null })])
    ).toBe('');
  });

  it('serialises every node the editor can write', async () => {
    const allNodes = mockRichTextAllNodes();
    const editorNodes = {
      ...allNodes,
      content: allNodes.content?.filter(node => node.type !== 'image'),
    } as RichtextJSONDocument;

    expect(
      await blocksToFeedHtml([mockRichTextBlock({ richText: editorNodes })])
    ).toBe(
      '<h2 data-id="all-nodes">Every node</h2>' +
        '<p>First line<br>Second line</p>' +
        '<ul><li><p>Bullet one</p></li><li><p>Bullet two</p></li></ul>' +
        '<ol><li><p>Step one</p></li><li><p>Step two</p></li></ol>' +
        '<blockquote><p>A quote</p></blockquote>' +
        '<pre><code>const answer = 42;</code></pre>' +
        '<table style="min-width: 50px;"><colgroup><col style="min-width: 25px;"><col style="min-width: 25px;"></colgroup>' +
        '<tbody><tr><th><p>Name</p></th><th><p>Value</p></th></tr>' +
        '<tr><td><p>Answer</p></td><td><p>42</p></td></tr></tbody></table>'
    );
  });

  it('keeps a mark open across the text pieces it spans', async () => {
    expect(
      await blocksToFeedHtml([
        paragraph(
          { textAlign: null },
          { type: 'text', text: 'bold ', marks: [{ type: 'bold' }] },
          {
            type: 'text',
            text: 'both',
            marks: [{ type: 'bold' }, { type: 'italic' }],
          },
          { type: 'text', text: ' plain' }
        ),
      ])
    ).toBe('<p><strong>bold <em>both</em></strong> plain</p>');
  });

  it('writes inline styles the way a browser does', async () => {
    expect(
      await blocksToFeedHtml([
        paragraph(
          { textAlign: 'center' },
          {
            type: 'text',
            text: 'red',
            marks: [{ type: 'textStyle', attrs: { color: '#ff0000' } }],
          }
        ),
      ])
    ).toBe(
      '<p style="text-align: center;"><span style="color: #ff0000;">red</span></p>'
    );
  });

  it('escapes the text and attributes of rich text', async () => {
    expect(
      await blocksToFeedHtml([
        paragraph(
          { textAlign: null },
          { type: 'text', text: 'Tom & <b>Jerry</b>\u00a0' },
          {
            type: 'text',
            text: 'link',
            marks: [
              {
                type: 'link',
                attrs: { href: 'https://example.com/?a=1&b="<2>"' },
              },
            ],
          }
        ),
      ])
    ).toBe(
      '<p>Tom &amp; &lt;b&gt;Jerry&lt;/b&gt;&nbsp;' +
        '<a target="_blank" rel="noopener noreferrer nofollow" href="https://example.com/?a=1&amp;b=&quot;<2>&quot;">link</a></p>'
    );
  });

  it('escapes text it writes itself', async () => {
    expect(
      await blocksToFeedHtml([
        mockQuoteBlock({ quote: 'Tom & <b>Jerry</b>', author: '"Me"' }),
      ])
    ).toBe(
      '<blockquote><p>Tom &amp; &lt;b&gt;Jerry&lt;/b&gt;</p><cite>&quot;Me&quot;</cite></blockquote>'
    );
  });

  it('drops blocks it cannot serialise', async () => {
    expect(
      await blocksToFeedHtml([
        { __typename: 'PollBlock' },
        { __typename: 'HTMLBlock' },
      ])
    ).toBe('');
  });

  it('keeps the document order', async () => {
    expect(
      await blocksToFeedHtml([
        mockTitleBlock({ title: 'One', lead: null }),
        mockImageBlock({ image: null, caption: 'Two' }),
        richText('Three'),
        mockQuoteBlock({ quote: 'Four', author: null }),
      ])
    ).toBe(
      '<h2>One</h2><figure><figcaption>Two</figcaption></figure><p>Three</p><blockquote><p>Four</p></blockquote>'
    );
  });

  it('inlines the blocks of a flex block in reading order', async () => {
    expect(
      await blocksToFeedHtml([
        mockFlexBlock({
          blocks: [
            mockBlockWithAlignment({
              alignment: mockFlexAlignment({ x: 6, y: 1 }),
              block: richText('Right'),
            }),
            mockBlockWithAlignment({
              alignment: mockFlexAlignment({ x: 0, y: 1 }),
              block: richText('Left'),
            }),
            mockBlockWithAlignment({
              alignment: mockFlexAlignment({ x: 0, y: 0 }),
              block: mockTitleBlock({ title: 'Top', lead: null }),
            }),
          ],
        }),
      ])
    ).toBe('<h2>Top</h2><p>Left</p><p>Right</p>');
  });

  it('serialises nothing for no blocks', async () => {
    expect(await blocksToFeedHtml([])).toBe('');
  });
});
