import { renderReviewText, toReviewBlocks } from './article-text';

const paragraph = (text: string) => ({
  type: 'paragraph',
  content: [{ type: 'text', text }],
});

describe('toReviewBlocks', () => {
  it('keeps the position of each block in the revision as its index', () => {
    const blocks = toReviewBlocks([
      { type: 'title', preTitle: 'Bern', title: 'Der Titel', lead: 'Der Lead' },
      { type: 'event', filter: {} },
      {
        type: 'richText',
        richText: { type: 'doc', content: [paragraph('Erster Absatz.')] },
      },
    ]);

    expect(blocks.map(({ index, type }) => [index, type])).toEqual([
      [0, 'title'],
      [2, 'richText'],
    ]);
  });

  it('reads pre-title, title and lead of a title block', () => {
    const [block] = toReviewBlocks([
      { type: 'title', preTitle: 'Bern', title: 'Der Titel', lead: 'Der Lead' },
    ]);

    expect(block.text).toBe(
      'Dachzeile: Bern\nTitel: Der Titel\nLead: Der Lead'
    );
  });

  it('separates paragraphs, headings and list items of rich text', () => {
    const [block] = toReviewBlocks([
      {
        type: 'richText',
        richText: {
          type: 'doc',
          content: [
            {
              type: 'heading',
              attrs: { level: 2 },
              content: [{ type: 'text', text: 'Zwischentitel' }],
            },
            {
              type: 'paragraph',
              content: [
                { type: 'text', text: 'Ein ' },
                { type: 'text', text: 'fetter', marks: [{ type: 'bold' }] },
                { type: 'text', text: ' Satz.' },
              ],
            },
            {
              type: 'bulletList',
              content: [
                { type: 'listItem', content: [paragraph('Punkt eins')] },
                { type: 'listItem', content: [paragraph('Punkt zwei')] },
              ],
            },
          ],
        },
      },
    ]);

    expect(block.text).toBe(
      'Zwischentitel\n\nEin fetter Satz.\n\n- Punkt eins\n- Punkt zwei'
    );
  });

  it('reads quotes, captions and listicles', () => {
    const blocks = toReviewBlocks([
      { type: 'quote', quote: 'Das stimmt so nicht.', author: 'Anna Muster' },
      { type: 'image', caption: 'Das Bundeshaus' },
      {
        type: 'listicle',
        items: [
          {
            title: 'Erstens',
            richText: { type: 'doc', content: [paragraph('Weil es so ist.')] },
          },
        ],
      },
    ]);

    expect(blocks.map(({ text }) => text)).toEqual([
      'Zitat: Das stimmt so nicht.\nZitiert: Anna Muster',
      'Bildlegende: Das Bundeshaus',
      'Erstens\n\nWeil es so ist.',
    ]);
  });

  it('reads the blocks inside a flex block under the flex block index', () => {
    const blocks = toReviewBlocks([
      {
        type: 'flexBlock',
        blocks: [
          {
            alignment: {},
            block: {
              type: 'richText',
              richText: { type: 'doc', content: [paragraph('Links.')] },
            },
          },
          { alignment: {}, block: { type: 'quote', quote: 'Rechts.' } },
        ],
      },
    ]);

    expect(blocks).toEqual([
      { index: 0, type: 'flexBlock', text: 'Links.\n\nZitat: Rechts.' },
    ]);
  });

  it('leaves out hidden blocks and blocks without text', () => {
    expect(
      toReviewBlocks([
        { type: 'quote', quote: 'Versteckt', disabled: true },
        { type: 'richText', richText: { type: 'doc', content: [] } },
        { type: 'image', caption: '' },
        { type: 'poll' },
      ])
    ).toEqual([]);
  });

  it('returns nothing for blocks that are not a list', () => {
    expect(toReviewBlocks(null)).toEqual([]);
    expect(toReviewBlocks('nope')).toEqual([]);
  });
});

describe('renderReviewText', () => {
  it('numbers every block so a finding can point at it', () => {
    const text = renderReviewText({
      title: 'Der Titel',
      lead: 'Der Lead',
      authors: ['Anna Muster'],
      blocks: [
        { index: 0, type: 'title', text: 'Titel: Der Titel' },
        { index: 2, type: 'richText', text: 'Erster Absatz.' },
      ],
    });

    expect(text).toBe(
      [
        'Titel: Der Titel',
        'Lead: Der Lead',
        'Autor:innen: Anna Muster',
        '',
        '[Block 0 | title]',
        'Titel: Der Titel',
        '',
        '[Block 2 | richText]',
        'Erster Absatz.',
      ].join('\n')
    );
  });

  it('leaves out metadata that is not set', () => {
    expect(
      renderReviewText({
        authors: [],
        blocks: [{ index: 0, type: 'richText', text: 'Text.' }],
      })
    ).toBe('[Block 0 | richText]\nText.');
  });
});
