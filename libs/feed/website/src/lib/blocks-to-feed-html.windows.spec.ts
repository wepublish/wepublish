import {
  mockRichTextBlock,
  mockRichTextParagraph,
} from '@wepublish/mocks/website';
import type { RichtextJSONDocument } from '@wepublish/richtext';

import { blocksToFeedHtml, toHtml } from './blocks-to-feed-html';

const windows = vi.hoisted(() => ({ opened: 0 }));

vi.mock('happy-dom', async importOriginal => {
  const actual = await importOriginal<typeof import('happy-dom')>();

  return {
    ...actual,
    Window: class extends actual.Window {
      constructor(...args: ConstructorParameters<typeof actual.Window>) {
        super(...args);
        windows.opened += 1;
      }
    },
  };
});

const article = (richTextBlocks: number) =>
  Array.from({ length: richTextBlocks }, (_, index) =>
    mockRichTextBlock({ richText: mockRichTextParagraph(`Block ${index}`) })
  );

describe('blocksToFeedHtml windows', () => {
  it('renders every document of every feed without a browser window', async () => {
    const feeds = await Promise.all([
      blocksToFeedHtml(article(4)),
      blocksToFeedHtml(article(4)),
      blocksToFeedHtml(article(4)),
    ]);

    expect(feeds).toEqual(
      Array(3).fill('<p>Block 0</p><p>Block 1</p><p>Block 2</p><p>Block 3</p>')
    );
    expect(windows.opened).toBe(0);
  });

  it('keeps rendering after a document that cannot be serialised', async () => {
    await expect(
      toHtml({
        type: 'doc',
        content: [{ type: 'no-such-node' }],
      } as unknown as RichtextJSONDocument)
    ).rejects.toThrow('no-such-node');

    expect(await blocksToFeedHtml(article(2))).toBe(
      '<p>Block 0</p><p>Block 1</p>'
    );
    expect(windows.opened).toBe(0);
  });
});
