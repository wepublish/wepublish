import * as vm from 'node:vm';
import { MarkdownRefused, RichTextNode } from './rich-text-markdown';
import {
  StoredBlock,
  patchFromMarkdown,
  renderBlocks,
} from './content-markdown';
import { timeLimit } from './time-limit';

const p = (text: string, attrs?: Record<string, unknown>): RichTextNode => ({
  type: 'paragraph',
  ...(attrs && { attrs }),
  content: [{ type: 'text', text }],
});
const doc = (...content: RichTextNode[]) => ({ type: 'doc', content });
const rich = (...content: RichTextNode[]): StoredBlock => ({
  __typename: 'RichTextBlock',
  richText: doc(...content),
});
const title: StoredBlock = {
  __typename: 'TitleBlock',
  preTitle: 'Stadtrat',
  title: 'Neue Brücke',
  lead: 'Sie kostet mehr.',
};
const image: StoredBlock = {
  __typename: 'ImageBlock',
  caption: 'Die Brücke (Bild: Keystone)',
};
const quote: StoredBlock = {
  __typename: 'QuoteBlock',
  quote: 'Das ist zu viel',
  author: 'Anna Muster',
};

const IMAGE = '0f8fad5b-d9cb-469f-a165-70867728950e';

const article = [
  title,
  rich(p('Erster Absatz.'), p('Zweiter Absatz.')),
  image,
  rich(p('Dritter Absatz.')),
  quote,
];

const markdown = `[[block 0: title – Stadtrat – Neue Brücke – Sie kostet mehr.]]

Erster Absatz.

Zweiter Absatz.

[[block 2: image – Die Brücke (Bild: Keystone)]]

Dritter Absatz.

[[block 4: quote – Das ist zu viel – Anna Muster]]`;

describe('renderBlocks', () => {
  it('writes text as Markdown and every other block as one line', () => {
    expect(renderBlocks(article)).toBe(markdown);
  });

  it('marks where a text block ends when the next one is text too', () => {
    expect(renderBlocks([rich(p('a')), rich(p('b'))])).toBe(
      'a\n\n[[block 1: text]]\n\nb'
    );
  });

  it('marks a text block that is hidden, timed or styled', () => {
    expect(
      renderBlocks([
        { ...rich(p('a')), disabled: true },
        { ...rich(p('b')), timing: { from: '2026-12-24T00:00:00.000Z' } },
        { ...rich(p('c')), blockStyle: 'box', blockStyleName: 'Infobox' },
      ])
    ).toBe(
      '[[block 0: text, hidden]]\n\na\n\n[[block 1: text, timed]]\n\nb\n\n[[block 2: text, style Infobox]]\n\nc'
    );
  });

  it('gives what Markdown cannot carry a line of its own', () => {
    const merged: RichTextNode = {
      type: 'table',
      content: [
        {
          type: 'tableRow',
          content: [
            {
              type: 'tableHeader',
              attrs: { colspan: 2 },
              content: [p('Jahr')],
            },
          ],
        },
      ],
    };

    expect(renderBlocks([rich(p('a'), merged, p('b'))])).toBe(
      'a\n\n[[block 0.1: table – Jahr]]\n\nb'
    );
  });

  it('keeps a text block without text', () => {
    expect(renderBlocks([rich({ type: 'paragraph' }), image])).toBe(
      '[[block 0: empty text]]\n\n[[block 1: image – Die Brücke (Bild: Keystone)]]'
    );
  });

  it('shows what is inside lists, columns and templates', () => {
    expect(
      renderBlocks([
        {
          __typename: 'ListicleBlock',
          items: [
            { title: 'Eins', richText: doc(p('Erstens')) },
            { title: 'Zwei', richText: doc(p('Zweitens')) },
          ],
        },
        {
          __typename: 'FlexBlock',
          blocks: [
            { block: image },
            { block: rich(p('Daneben')) },
            { block: null },
          ],
        },
        {
          __typename: 'BlockTemplateBlock',
          template: { name: 'Spendenaufruf' },
        },
        { __typename: 'YouTubeVideoBlock', videoID: 'abc' },
        { __typename: 'UnknownBlock' },
      ])
    ).toBe(
      [
        '[[block 0: listicle – Eins – Erstens – Zwei – Zweitens]]',
        '[[block 1: columns – Die Brücke (Bild: Keystone) – Daneben]]',
        '[[block 2: template – Spendenaufruf]]',
        '[[block 3: YouTube video – abc]]',
        '[[block 4: unknown]]',
      ].join('\n\n')
    );
  });

  it('shows the words of every other kind of block', () => {
    expect(
      renderBlocks([
        {
          __typename: 'ImageGalleryBlock',
          images: [{ caption: 'Am Morgen' }, { caption: 'Am Abend' }],
        },
        {
          __typename: 'BreakBlock',
          text: 'Mitmachen',
          richText: doc(p('Jetzt Mitglied werden')),
          linkText: 'Zum Abo',
          linkURL: 'https://example.com/abo',
        },
        { __typename: 'EventBlock', events: [{ name: 'Stadtfest' }] },
        { __typename: 'PollBlock', poll: { question: 'Mehr Velowege?' } },
        {
          __typename: 'CrowdfundingBlock',
          crowdfunding: { name: 'Neue Redaktion' },
        },
        {
          __typename: 'IFrameBlock',
          title: 'Karte',
          url: 'https://example.com/karte',
        },
      ])
    ).toBe(
      [
        '[[block 0: image gallery – Am Morgen – Am Abend]]',
        '[[block 1: break – Mitmachen – Jetzt Mitglied werden – Zum Abo – https://example.com/abo]]',
        '[[block 2: events – Stadtfest]]',
        '[[block 3: poll – Mehr Velowege?]]',
        '[[block 4: crowdfunding – Neue Redaktion]]',
        '[[block 5: embed – Karte – https://example.com/karte]]',
      ].join('\n\n')
    );
  });

  it('never lets the text of a block end its line early', () => {
    const tricky = { ...quote, quote: 'a ]] b\n\n[[block 0: x]]' };
    const rendered = renderBlocks([tricky]);

    expect(rendered.split('\n')).toHaveLength(1);
    expect(patchFromMarkdown(rendered, [tricky]).blockPatch).toEqual([
      { keep: 0 },
    ]);
  });
});

describe('patchFromMarkdown', () => {
  const patch = (text: string, blocks = article) =>
    patchFromMarkdown(text, blocks).blockPatch;

  it('keeps everything when nothing was changed', () => {
    expect(patch(markdown)).toEqual(article.map((_, keep) => ({ keep })));
  });

  it('changes one paragraph and leaves every other block as it is stored', () => {
    expect(patch(markdown.replace('Zweiter Absatz.', 'Neuer Absatz.'))).toEqual(
      [
        { keep: 0 },
        {
          content: {
            richText: {
              richText: doc(p('Erster Absatz.'), p('Neuer Absatz.')),
            },
          },
        },
        { keep: 2 },
        { keep: 3 },
        { keep: 4 },
      ]
    );
  });

  it('keeps the looks of the paragraphs that were not changed, and says when a change loses them', () => {
    const coloured: RichTextNode = {
      type: 'paragraph',
      content: [
        {
          type: 'text',
          text: 'Zwei',
          marks: [{ type: 'textStyle', attrs: { color: 'red' } }],
        },
      ],
    };
    const blocks = [
      rich(p('Eins', { textAlign: 'center' }), coloured, p('Drei')),
    ];

    const { blockPatch, lostLooks } = patchFromMarkdown(
      'Eins\n\nZwei neu\n\nDrei',
      blocks
    );

    expect(blockPatch).toEqual([
      {
        content: {
          richText: {
            richText: doc(
              p('Eins', { textAlign: 'center' }),
              p('Zwei neu'),
              p('Drei')
            ),
          },
        },
      },
    ]);
    expect(lostLooks).toBe(1);
    expect(
      patchFromMarkdown(markdown.replace('Erster', 'Neuer'), article).lostLooks
    ).toBe(0);
  });

  it('keeps empty paragraphs next to the ones that stay', () => {
    const empty = { type: 'paragraph' };
    const blocks = [rich(p('a'), empty, p('b'), empty)];

    expect(patch('a\n\nneu\n\nb', blocks)).toEqual([
      {
        content: {
          richText: { richText: doc(p('a'), empty, p('neu'), p('b'), empty) },
        },
      },
    ]);
    expect(patch('a\n\nb', blocks)).toEqual([{ keep: 0 }]);
  });

  it('keeps the alignment of a paragraph that was changed', () => {
    const blocks = [
      rich(p('Eins'), p('Zwei', { textAlign: 'right' }), p('Drei')),
    ];

    expect(patchFromMarkdown('Eins\n\nZwei neu\n\nDrei', blocks)).toEqual({
      blockPatch: [
        {
          content: {
            richText: {
              richText: doc(
                p('Eins'),
                p('Zwei neu', { textAlign: 'right' }),
                p('Drei')
              ),
            },
          },
        },
      ],
      lostLooks: 0,
    });
    expect(
      patchFromMarkdown('Eins\n\nZwei\n\nNeu\n\nDrei', blocks).blockPatch
    ).toEqual([
      {
        content: {
          richText: {
            richText: doc(
              p('Eins'),
              p('Zwei', { textAlign: 'right' }),
              p('Neu'),
              p('Drei')
            ),
          },
        },
      },
    ]);
  });

  it('keeps the empty paragraphs around a paragraph that was changed', () => {
    const empty = { type: 'paragraph' };
    const changed = (text: string, ...content: RichTextNode[]) =>
      expect(patch(text, [rich(...content)]));
    const saved = (...content: RichTextNode[]) => [
      { content: { richText: { richText: doc(...content) } } },
    ];

    changed(
      'Eins\n\nZwei neu\n\nDrei',
      p('Eins'),
      empty,
      p('Zwei'),
      empty,
      empty,
      p('Drei')
    ).toEqual(saved(p('Eins'), empty, p('Zwei neu'), empty, empty, p('Drei')));
    changed('Eins neu\n\nZwei', empty, p('Eins'), p('Zwei')).toEqual(
      saved(empty, p('Eins neu'), p('Zwei'))
    );
    changed('Eins\n\nZwei neu', p('Eins'), p('Zwei'), empty).toEqual(
      saved(p('Eins'), p('Zwei neu'), empty)
    );
    changed('Eins neu', empty, p('Eins'), empty).toEqual(
      saved(empty, p('Eins neu'), empty)
    );
    changed(
      'Eins\n\nDrei',
      p('Eins'),
      empty,
      p('Zwei'),
      empty,
      p('Drei')
    ).toEqual(saved(p('Eins'), empty, p('Drei')));
    changed(
      'Eins neu\n\nDazu\n\nZwei',
      empty,
      p('Eins'),
      empty,
      p('Zwei')
    ).toEqual(saved(empty, p('Eins neu'), p('Dazu'), empty, p('Zwei')));
  });

  it('keeps how a link opens and looks when the text around it changes', () => {
    const link = (
      text: string,
      attrs: Record<string, unknown>
    ): RichTextNode => ({
      type: 'text',
      text,
      marks: [{ type: 'link', attrs }],
    });
    const text = (text: string): RichTextNode => ({ type: 'text', text });
    const newTab = {
      href: 'https://a.test/',
      target: '_blank',
      rel: 'noopener',
      class: null,
    };
    const button = { href: 'https://b.test/', variant: 'buttonLinkMain' };
    const line = (...content: RichTextNode[]) => ({
      type: 'paragraph',
      content,
    });
    const blocks = [
      rich(
        line(
          text('Siehe '),
          link('hier', newTab),
          text(' und '),
          link('dort', button)
        ),
        p('Ende')
      ),
    ];

    expect(
      patchFromMarkdown(
        'Lies [hier](https://a.test/) und [dort](https://b.test/)\n\nEnde',
        blocks
      )
    ).toEqual({
      blockPatch: [
        {
          content: {
            richText: {
              richText: doc(
                line(
                  text('Lies '),
                  link('hier', newTab),
                  text(' und '),
                  link('dort', button)
                ),
                p('Ende')
              ),
            },
          },
        },
      ],
      lostLooks: 0,
    });

    expect(
      patch(
        'Siehe [hier](https://neu.test/) und [dort](https://b.test/)\n\nEnde',
        blocks
      )
    ).toEqual([
      {
        content: {
          richText: {
            richText: doc(
              line(
                text('Siehe '),
                link('hier', { ...newTab, href: 'https://neu.test/' }),
                text(' und '),
                link('dort', button)
              ),
              p('Ende')
            ),
          },
        },
      },
    ]);

    expect(
      patch(
        'Siehe [hier](https://a.test/)\n\nUnd [dort](https://b.test/), [nochmals](https://b.test/)\n\nEnde',
        blocks
      )
    ).toEqual([
      {
        content: {
          richText: {
            richText: doc(
              line(text('Siehe '), link('hier', newTab)),
              line(
                text('Und '),
                link('dort', button),
                text(', '),
                link('nochmals', { href: 'https://b.test/' })
              ),
              p('Ende')
            ),
          },
        },
      },
    ]);
  });

  it('gives each of two equal paragraphs its own looks', () => {
    const blocks = [
      rich(p('Gleich', { textAlign: 'center' }), p('Mitte'), p('Gleich')),
    ];

    expect(patch('Neu\n\nMitte\n\nGleich', blocks)).toEqual([
      {
        content: {
          richText: {
            richText: doc(
              p('Neu', { textAlign: 'center' }),
              p('Mitte'),
              p('Gleich')
            ),
          },
        },
      },
    ]);
    expect(
      patch('[[block 1]]\n\nGleich', [
        rich(p('Gleich', { textAlign: 'center' })),
        image,
        rich(p('Gleich')),
      ])
    ).toEqual([{ keep: 1 }, { keep: 2 }]);
  });

  it('writes the cells of a table with all the website needs', () => {
    const cell = (type: string, text: string) => ({
      type,
      attrs: { colspan: 1, rowspan: 1, colwidth: null },
      content: [p(text)],
    });

    expect(patch('| Jahr |\n| --- |\n| 2025 |', [])).toEqual([
      {
        content: {
          richText: {
            richText: doc({
              type: 'table',
              content: [
                { type: 'tableRow', content: [cell('tableHeader', 'Jahr')] },
                { type: 'tableRow', content: [cell('tableCell', '2025')] },
              ],
            }),
          },
        },
      },
    ]);
  });

  it('writes lists and quotes the editor can open', () => {
    const item = (...content: RichTextNode[]) => ({
      type: 'listItem',
      content,
    });
    const empty = { type: 'paragraph' };

    expect(patch('- # Titel\n- > Zitat\n- Text\n\n>', [])).toEqual([
      {
        content: {
          richText: {
            richText: doc(
              {
                type: 'bulletList',
                content: [
                  item(p('Titel')),
                  item(empty, { type: 'blockquote', content: [p('Zitat')] }),
                  item(p('Text')),
                ],
              },
              { type: 'blockquote', content: [empty] }
            ),
          },
        },
      },
    ]);
  });

  it('keeps style, time window and hidden state of a text block that changes', () => {
    const timing = { from: '2026-12-24T00:00:00.000Z', to: null };
    const blocks = [
      image,
      {
        ...rich(p('alt')),
        disabled: true,
        blockStyle: 'box',
        blockStyleName: 'Infobox',
        timing,
      },
    ];
    const text = renderBlocks(blocks);

    expect(patch(text.replace('alt', 'neu'), blocks)).toEqual([
      { keep: 0 },
      {
        content: {
          richText: {
            richText: doc(p('neu')),
            disabled: true,
            blockStyle: 'box',
            blockStyleName: 'Infobox',
            timing,
          },
        },
      },
    ]);
  });

  it('lets blocks and paragraphs be moved', () => {
    expect(
      patch(
        '[[block 0]]\n\nDritter Absatz.\n\n[[block 4]]\n\nErster Absatz.\n\nZweiter Absatz.\n\n[[block 2]]'
      )
    ).toEqual([
      { keep: 0 },
      { keep: 3 },
      { keep: 4 },
      { keep: 1 },
      { keep: 2 },
    ]);
  });

  it('takes new text between two blocks', () => {
    expect(patch('[[block 0]]\n\nNeu\n\n[[block 1]]', [title, image])).toEqual([
      { keep: 0 },
      { content: { richText: { richText: doc(p('Neu')) } } },
      { keep: 1 },
    ]);
  });

  it('puts a part Markdown cannot carry back into its text', () => {
    const video: RichTextNode = { type: 'video', attrs: { src: 'x' } };
    const blocks = [rich(p('a'), video, p('b'))];

    expect(patch('a neu\n\n[[block 0.1: video]]\n\nb', blocks)).toEqual([
      { content: { richText: { richText: doc(p('a neu'), video, p('b')) } } },
    ]);
    expect(patch(renderBlocks(blocks), blocks)).toEqual([{ keep: 0 }]);
  });

  it('removes a text block whose text was deleted', () => {
    expect(patch('[[block 0]]\n\n[[block 1]]', [title, image])).toEqual([
      { keep: 0 },
      { keep: 1 },
    ]);
    expect(patch('a', [rich(p('a')), rich(p('b'))])).toEqual([{ keep: 0 }]);
  });

  it('removes the last paragraph when it was deleted', () => {
    expect(patch('a', [rich(p('a'), p('b'))])).toEqual([
      { content: { richText: { richText: doc(p('a')) } } },
    ]);
  });

  it('does not hide text that was moved out of a hidden block', () => {
    const hidden = { ...rich(p('b')), disabled: true };

    expect(patch('b\n\n[[block 0]]\n\n[[block 1]]', [title, hidden])).toEqual([
      { content: { richText: { richText: doc(p('b')) } } },
      { keep: 0 },
    ]);
  });

  it('starts from nothing for a new article', () => {
    expect(patch('## Titel\n\nText', [])).toEqual([
      {
        content: {
          richText: {
            richText: doc(
              {
                type: 'heading',
                attrs: { level: 2, id: 'titel' },
                content: [{ type: 'text', text: 'Titel' }],
              },
              p('Text')
            ),
          },
        },
      },
    ]);
  });

  it.each([
    [
      'leaves out a block',
      markdown.replace(/\[\[block 2.*\]\]\n\n/, ''),
      '[[block 2: image – Die Brücke (Bild: Keystone)]]',
    ],
    [
      'names a block twice',
      `${markdown}\n\n[[block 2]]`,
      'block 2 is there twice',
    ],
    [
      'names a block that does not exist',
      `${markdown}\n\n[[block 9]]`,
      'no block 9',
    ],
    [
      'changes the words of the title block',
      markdown.replace('Neue Brücke', 'Alte Brücke'),
      'cannot be changed here',
    ],
    [
      'changes both parts of a quote at once',
      markdown.replace('Das ist zu viel – Anna Muster', 'Gut so – Beat Keller'),
      'cannot be changed here',
    ],
    [
      'contains an image that is not in the library',
      `${markdown}\n\n![x](https://example.com/a.png)`,
      '![caption](image:…)',
    ],
    [
      'has an image within a paragraph',
      `${markdown}\n\nHier ![x](image:${IMAGE}) steht es.`,
      'line of its own',
    ],
  ])('refuses a text that %s', (_name, text, message) => {
    expect(() => patch(text)).toThrow(MarkdownRefused);
    expect(() => patch(text)).toThrow(message);
  });

  it('does not mind how a model repeats the line of a block', () => {
    expect(
      patch(
        markdown
          .replace(
            '[[block 2: image – Die Brücke (Bild: Keystone)]]',
            '  [[block 2: image - Die Brücke (Bild: Keystone)]]  '
          )
          .replace(
            '[[block 4: quote – Das ist zu viel – Anna Muster]]',
            '[[block 4: quote – "Das ist zu viel" – Anna Muster]]'
          )
      )
    ).toEqual(article.map((_, keep) => ({ keep })));
  });

  it('refuses to lose a hidden text block', () => {
    const blocks = [rich(p('a')), { ...rich(p('b')), disabled: true }];

    expect(() => patch('a', blocks)).toThrow('[[block 1: text, hidden]]');
  });

  it('refuses to let visible text slip into a hidden block', () => {
    const blocks = [
      rich(p('a')),
      { ...rich(p('b')), disabled: true },
      rich(p('c')),
    ];

    expect(() => patch('a\n\n[[block 1]]\n\nb\n\nc', blocks)).toThrow(
      '[[block 2: text]]'
    );
    expect(patch('a\n\n[[block 1]]\n\nb\n\n[[block 2]]\n\nc', blocks)).toEqual([
      { keep: 0 },
      { keep: 1 },
      { keep: 2 },
    ]);
  });

  it('refuses to lose a part Markdown cannot carry', () => {
    const video: RichTextNode = { type: 'video', attrs: { src: 'x' } };

    expect(() => patch('a\n\nb', [rich(p('a'), video, p('b'))])).toThrow(
      '[[block 0.1: video]]'
    );
  });
});

describe('images, quotes and videos in the text', () => {
  const text = (...content: RichTextNode[]) => ({
    content: { richText: { richText: doc(...content) } },
  });
  const picture = (caption?: string) => ({
    content: { image: { imageID: IMAGE, ...(caption && { caption }) } },
  });

  it('puts an image of the library between two paragraphs of a text', () => {
    expect(
      patchFromMarkdown(`a\n\n![Das Bad heute](image:${IMAGE})\n\nb`, [
        rich(p('a'), p('b')),
      ]).blockPatch
    ).toEqual([text(p('a')), picture('Das Bad heute'), text(p('b'))]);
  });

  it.each([
    [`![](image:${IMAGE})`, undefined],
    [`![Das Bad [Foto: Keller]](image:${IMAGE})`, 'Das Bad [Foto: Keller]'],
    [`  ![Das \\*Bad\\*](${IMAGE} "Titel")  `, 'Das *Bad*'],
    [`![Das Bad](bild:${IMAGE})`, 'Das Bad'],
    [`![Das Bad]( image:${IMAGE.toUpperCase()} )`, 'Das Bad'],
  ])('reads %s', (line, caption) => {
    expect(patchFromMarkdown(line, []).blockPatch).toEqual([picture(caption)]);
  });

  it('adds it before, between and after other blocks without touching them', () => {
    expect(
      patchFromMarkdown(
        `![eins](image:${IMAGE})\n\n${markdown.replace('[[block 2', `![zwei](image:${IMAGE})\n[[block 2`)}\n![drei](image:${IMAGE})`,
        article
      ).blockPatch
    ).toEqual([
      picture('eins'),
      { keep: 0 },
      { keep: 1 },
      picture('zwei'),
      { keep: 2 },
      { keep: 3 },
      { keep: 4 },
      picture('drei'),
    ]);
  });

  it('keeps the looks of a text block on both sides of what is put into it', () => {
    const looks = {
      blockStyle: 'box',
      blockStyleName: 'Infobox',
      timing: { from: '2026-12-24T00:00:00.000Z' },
      disabled: false,
    };

    expect(
      patchFromMarkdown(`[[block 0]]\n\na\n\n![](image:${IMAGE})\n\nb`, [
        { ...rich(p('a'), p('b')), ...looks },
      ]).blockPatch
    ).toEqual([
      { content: { richText: { richText: doc(p('a')), ...looks } } },
      picture(),
      { content: { richText: { richText: doc(p('b')), ...looks } } },
    ]);
  });

  it('keeps the looks of paragraphs and empty ones around it', () => {
    const centered = p('a', { textAlign: 'center' });

    expect(
      patchFromMarkdown(`a\n\n![](image:${IMAGE})\n\nneu`, [
        rich(centered, { type: 'paragraph' }, p('b', { textAlign: 'right' })),
      ]).blockPatch
    ).toEqual([
      text(centered, { type: 'paragraph' }),
      picture(),
      text(p('neu', { textAlign: 'right' })),
    ]);
  });

  it.each([
    ['> Das Bad gehört allen.\n> — Ruth Frei', 'Das Bad gehört allen.'],
    ['> Das Bad gehört allen.\n>\n> – Ruth Frei', 'Das Bad gehört allen.'],
    ['> «Das Bad gehört allen.»\n-- Ruth Frei', '«Das Bad gehört allen.»'],
    [
      '> Das Bad – und zwar jedes –\n> gehört **allen**.\n> — *Ruth Frei*',
      'Das Bad – und zwar jedes – gehört allen.',
    ],
    ['> «Das Bad gehört allen.» — Ruth Frei', '«Das Bad gehört allen.»'],
  ])('makes a quote block of %s', (written, quote) => {
    expect(patchFromMarkdown(`a\n\n${written}\n\nb`, []).blockPatch).toEqual([
      text(p('a')),
      { content: { quote: { quote, author: 'Ruth Frei' } } },
      text(p('b')),
    ]);
  });

  it.each([
    '> Das Bad gehört allen.',
    '> Das Bad – und zwar jedes – gehört allen.',
    '> Es gibt zwei Dinge:\n>\n> - Dach\n> - Heizung',
  ])('leaves %s a quote within the text', written => {
    const [{ content }] = patchFromMarkdown(written, []).blockPatch as {
      content: Record<string, unknown>;
    }[];

    expect(JSON.stringify(content['richText'])).toContain('"blockquote"');
  });

  it('refuses two images on one line', () => {
    expect(() =>
      patchFromMarkdown(`![Eins](image:${IMAGE}) ![Zwei](image:${IMAGE})`, [])
    ).toThrow(/line of its own/);
  });

  it.each([
    [
      `![Bild: Instagram @zurich_tourism_ch](image:${IMAGE})`,
      {
        image: {
          imageID: IMAGE,
          caption: 'Bild: Instagram @zurich_tourism_ch',
        },
      },
    ],
    [
      `![Quelle: https://example.com/a_b_c.pdf](image:${IMAGE})`,
      {
        image: {
          imageID: IMAGE,
          caption: 'Quelle: https://example.com/a_b_c.pdf',
        },
      },
    ],
    [
      '> Laut [Bericht](https://example.ch/b) steigt der Preis. — Anna',
      { quote: { quote: 'Laut Bericht steigt der Preis.', author: 'Anna' } },
    ],
    [
      '> «Wir bleiben.»\n> — Anna_Muster',
      { quote: { quote: '«Wir bleiben.»', author: 'Anna_Muster' } },
    ],
  ])('keeps the words of %s as they are meant', (written, content) => {
    expect(patchFromMarkdown(written, []).blockPatch).toEqual([{ content }]);
  });

  it.each([
    '> Ein Zitat ohne Quelle\n---',
    '> Die Forderungen:\n> – mehr Lohn\n> – weniger Arbeit',
  ])('invents no source for %s', written => {
    const { blockPatch } = patchFromMarkdown(`a\n\n${written}\n\nb`, []);

    expect(
      blockPatch.some(entry => 'content' in entry && 'quote' in entry.content)
    ).toBe(false);
  });

  it('leaves a quote longer than a quote block holds within the text', () => {
    const [{ content }] = patchFromMarkdown(
      `${`> ${'Wort '.repeat(160)}\n`.repeat(3)}> — Anna Muster`,
      []
    ).blockPatch as { content: Record<string, unknown> }[];

    expect(JSON.stringify(content['richText'])).toContain('"blockquote"');
  });

  it('takes the id of an image as it is written', () => {
    expect(
      patchFromMarkdown('![Saal](image:Ab3dEf9GhIjK1LmN)', []).blockPatch
    ).toEqual([
      { content: { image: { imageID: 'Ab3dEf9GhIjK1LmN', caption: 'Saal' } } },
    ]);
  });

  describe('stored as text', () => {
    const video = 'https://youtu.be/abcdefghijk';
    const tweet = 'https://x.com/nzz/status/1234567890';
    const link = (href: string): RichTextNode => ({
      type: 'text',
      text: href,
      marks: [{ type: 'link', attrs: { href } }],
    });
    const quoted = (words: string): RichTextNode => ({
      type: 'blockquote',
      content: [p(words)],
    });

    it.each<[string, RichTextNode]>([
      [
        'a link below a line break',
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'Das Video:' },
            { type: 'hardBreak' },
            link(tweet),
          ],
        },
      ],
      [
        'a link in a list',
        {
          type: 'bulletList',
          content: [
            {
              type: 'listItem',
              content: [
                p('Punkt eins'),
                { type: 'paragraph', content: [link(video)] },
              ],
            },
            { type: 'listItem', content: [p('Punkt zwei')] },
          ],
        },
      ],
      [
        'a quote in a list',
        {
          type: 'bulletList',
          content: [
            {
              type: 'listItem',
              content: [p('Punkt eins'), quoted('«Komm.» — Hans')],
            },
          ],
        },
      ],
      [
        'a quote in code',
        {
          type: 'codeBlock',
          content: [{ type: 'text', text: 'a\n> foo\n> — bar\nb' }],
        },
      ],
      [
        'a link in code',
        {
          type: 'codeBlock',
          content: [{ type: 'text', text: `x\n${video}\ny` }],
        },
      ],
      [
        'a quote with its source',
        quoted('«Das Bad gehört allen.» — Ruth Frei'),
      ],
    ])('stays as it is when other words change: %s', (_, node) => {
      const blocks = [title, rich(p('Erster Absatz.'), node)];
      const rendered = renderBlocks(blocks);

      expect(patchFromMarkdown(rendered, blocks).blockPatch).toEqual([
        { keep: 0 },
        { keep: 1 },
      ]);
      expect(
        patchFromMarkdown(rendered.replace('Erster', 'Neuer'), blocks, {
          edited: true,
        }).blockPatch
      ).toEqual([{ keep: 0 }, text(p('Neuer Absatz.'), node)]);
    });

    it.each([{}, { edited: true }])(
      'stays a quote within the text when a word in it changes: %o',
      how => {
        const blocks = [
          rich(
            p('Davor.'),
            quoted('«Das Bad gehört allen.» — Ruth Frei'),
            p('Danach.')
          ),
        ];

        expect(
          patchFromMarkdown(
            renderBlocks(blocks).replace('gehört', 'gehöre'),
            blocks,
            how
          ).blockPatch
        ).toEqual([
          text(
            p('Davor.'),
            quoted('«Das Bad gehöre allen.» — Ruth Frei'),
            p('Danach.')
          ),
        ]);
      }
    );

    it('becomes a video only where it was written new', () => {
      const blocks = [rich(p('Erster Absatz.'), p('Zweiter Absatz.'))];
      const written = `Erster Absatz.\n\n${video}\n\nZweiter Absatz.`;

      expect(
        patchFromMarkdown(written, blocks, {
          edited: true,
          fresh: [[0, 0]],
        }).blockPatch
      ).toEqual([
        text(
          p('Erster Absatz.'),
          {
            type: 'paragraph',
            content: [link(video)],
          },
          p('Zweiter Absatz.')
        ),
      ]);
      expect(
        patchFromMarkdown(written, blocks, {
          edited: true,
          fresh: [[16, 16 + video.length]],
        }).blockPatch
      ).toEqual([
        text(p('Erster Absatz.')),
        { content: { youTubeVideo: { videoID: 'abcdefghijk' } } },
        text(p('Zweiter Absatz.')),
      ]);
    });
  });

  it('keeps a quote that is stored within the text as it is', () => {
    const stored = rich({
      type: 'blockquote',
      content: [p('Das Bad gehört allen.'), p('— Ruth Frei')],
    });

    expect(
      patchFromMarkdown(renderBlocks([stored]), [stored]).blockPatch
    ).toEqual([{ keep: 0 }]);
  });

  it.each([
    [
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10s',
      { youTubeVideo: { videoID: 'dQw4w9WgXcQ' } },
    ],
    [
      '<https://youtu.be/dQw4w9WgXcQ>',
      { youTubeVideo: { videoID: 'dQw4w9WgXcQ' } },
    ],
    [
      'https://www.youtube.com/shorts/dQw4w9WgXcQ',
      { youTubeVideo: { videoID: 'dQw4w9WgXcQ' } },
    ],
    [
      '[Das Video](https://m.youtube.com/watch?app=desktop&v=dQw4w9WgXcQ)',
      { youTubeVideo: { videoID: 'dQw4w9WgXcQ' } },
    ],
    ['https://vimeo.com/76979871', { vimeoVideo: { videoID: '76979871' } }],
    [
      'https://www.instagram.com/p/CxYz_1-a/?img_index=1',
      { instagramPost: { postID: 'CxYz_1-a' } },
    ],
    [
      'https://x.com/stadtzuerich/status/1234567890',
      { twitterTweet: { userID: 'stadtzuerich', tweetID: '1234567890' } },
    ],
    [
      'https://www.tiktok.com/@stadt.zh/video/7234567890',
      { tikTokVideo: { userID: 'stadt.zh', videoID: '7234567890' } },
    ],
  ])('shows %s on its own line', (link, content) => {
    expect(patchFromMarkdown(`a\n\n${link}\n\nb`, []).blockPatch).toEqual([
      text(p('a')),
      { content },
      text(p('b')),
    ]);
  });

  it.each([
    'https://example.org/watch?v=dQw4w9WgXcQ',
    'https://youtube.com.example.org/watch?v=dQw4w9WgXcQ',
    'https://www.youtube.com/@stadtzuerich',
    'Das Video: https://youtu.be/dQw4w9WgXcQ',
  ])('leaves %s a link', link => {
    expect(
      patchFromMarkdown(link, []).blockPatch.map(entry =>
        'content' in entry ? Object.keys(entry.content) : entry
      )
    ).toEqual([['richText']]);
  });

  it('keeps a link to a video that is stored as text', () => {
    const link = 'https://youtu.be/dQw4w9WgXcQ';
    const stored = rich({
      type: 'paragraph',
      content: [
        {
          type: 'text',
          text: link,
          marks: [{ type: 'link', attrs: { href: link } }],
        },
      ],
    });

    expect(
      patchFromMarkdown(renderBlocks([stored]), [stored]).blockPatch
    ).toEqual([{ keep: 0 }]);
  });

  describe('that are there already', () => {
    const stored = [
      rich(p('a')),
      {
        ...image,
        imageID: IMAGE,
        linkUrl: 'https://example.org',
        blockStyle: 's1',
        blockStyleName: 'Gross',
        timing: null,
        disabled: true,
      },
      { ...quote, imageID: null },
    ];
    const rendered = renderBlocks(stored);
    const keep = [{ keep: 0 }, { keep: 1 }, { keep: 2 }];

    it('get another caption, and keep everything else', () => {
      const [, change] = patchFromMarkdown(
        rendered.replace('Die Brücke (Bild: Keystone)', 'Neu (Foto: Keller)'),
        stored
      ).blockPatch;

      expect(change).toEqual({
        content: {
          image: {
            imageID: IMAGE,
            linkUrl: 'https://example.org',
            blockStyle: 's1',
            blockStyleName: 'Gross',
            timing: null,
            disabled: true,
            caption: 'Neu (Foto: Keller)',
          },
        },
      });
    });

    it('get a caption if they have none', () => {
      const blocks = [{ __typename: 'ImageBlock', imageID: IMAGE }];

      expect(
        patchFromMarkdown('[[block 0: image – Neu]]', blocks).blockPatch
      ).toEqual([{ content: { image: { imageID: IMAGE, caption: 'Neu' } } }]);
    });

    it.each([
      ['Das ist zu viel', 'Das ist genug', { quote: 'Das ist genug' }],
      ['Anna Muster', 'Beat Keller', { author: 'Beat Keller' }],
    ])('get other words in a quote: %s', (from, to, changed) => {
      const [, , change] = patchFromMarkdown(
        rendered.replace(from, to),
        stored
      ).blockPatch;

      expect(change).toEqual({
        content: {
          quote: {
            imageID: null,
            quote: 'Das ist zu viel',
            author: 'Anna Muster',
            ...changed,
          },
        },
      });
    });

    it('change by a comma only if that was meant', () => {
      const written = rendered.replace('(Bild: Keystone)', '(Bild Keystone)');

      expect(patchFromMarkdown(written, stored).blockPatch).toEqual(keep);
      expect(
        patchFromMarkdown(written, stored, { edited: true }).blockPatch[1]
      ).toMatchObject({
        content: { image: { caption: 'Die Brücke (Bild Keystone)' } },
      });
    });

    it.each([
      [
        {
          ...image,
          imageID: IMAGE,
          caption: 'Das Rathaus von Bern im Winter, vom Bundesplatz aus',
        },
        '[[block 1: image – Das Rathaus von Bern im Winter…]]',
      ],
      [quote, '[[block 1: quote – Das ist zu viel – Anna…]]'],
      [quote, '[[block 1: quote – Das ist … – Anna Muster]]'],
      [
        {
          ...image,
          imageID: IMAGE,
          caption: 'Das Rathaus von Bern im Winter, vom Bundesplatz aus',
        },
        '[[block 1: image – Das Rathaus … im Winter … Bundesplatz aus]]',
      ],
    ])(
      'keep their words when the line is cut short with …: %s',
      (block, line) => {
        expect(
          patchFromMarkdown(`a\n\n${line}`, [rich(p('a')), block], {
            edited: true,
          }).blockPatch
        ).toEqual([{ keep: 0 }, { keep: 1 }]);
      }
    );

    it('are refused rather than taken as the caption when the cut line does not fit the block', () => {
      const block = {
        ...image,
        imageID: IMAGE,
        caption: 'Das Rathaus von Bern im Winter, vom Bundesplatz aus',
      };

      expect(() =>
        patchFromMarkdown(
          'a\n\n[[block 1: image – Das Rathaus … in Zürich … Bundesplatz aus]]',
          [rich(p('a')), block],
          { edited: true }
        )
      ).toThrow(
        /^The line \[\[block 1: image – Das Rathaus … in Zürich … Bundesplatz aus\]\] was shortened with ….*\[\[block 1\]\].*whole new caption/
      );
    });

    it('go away only if that was meant', () => {
      const without = rendered.replace(/\[\[block 1.*\]\]\n\n/, '');

      expect(() => patchFromMarkdown(without, stored)).toThrow(/edits/);
      expect(
        patchFromMarkdown(without, stored, { removed: [1] }).blockPatch
      ).toEqual([{ keep: 0 }, { keep: 2 }]);
    });
  });
});

describe('a text made to take long', () => {
  const inAMoment = <T>(run: () => T) => {
    const started = performance.now();
    const result = run();

    expect(performance.now() - started).toBeLessThan(2500);

    return result;
  };

  it.each([
    ['comments', `${'<!---->'.repeat(40)}x`],
    ['spaces in a line of a block', `[[block 1:${' '.repeat(20_000)}x`],
    ['open links', '[a]('.repeat(4000)],
    ['stars', '*a '.repeat(20_000)],
    [
      'a quote of stars',
      [
        ...Array.from({ length: 49 }, () => `> ${'*a '.repeat(666)}`),
        '> — Name',
      ].join('\n'),
    ],
    ['spaces', `a${' '.repeat(100_000)}b`],
    ['lines', '\n'.repeat(100_000)],
    ['short paragraphs', 'a\n\n'.repeat(60_000)],
  ])(
    'is written or refused in a moment: %s',
    (_, text) => {
      inAMoment(() => {
        try {
          patchFromMarkdown(text, []);
        } catch (error) {
          expect(error).toBeInstanceOf(MarkdownRefused);
        }
      });
    },
    60_000
  );

  it.each([
    ['comments', '<!-- a -->'.repeat(40) + 'x'],
    ['open links', '[a]('.repeat(4000)],
    ['spaces', `a${' '.repeat(100_000)}b`],
  ])(
    'is read in a moment, with the rest of the article: %s',
    (_, text) => {
      const read = inAMoment(() =>
        renderBlocks([rich(p('Davor.'), p(text), p('Danach.'))])
      );

      expect(read).toMatch(/^Davor\.\n\n/);
      expect(read).toMatch(/\n\nDanach\.$/);
    },
    60_000
  );

  it('does not take the time for every such paragraph again', () => {
    inAMoment(() =>
      renderBlocks([
        rich(...Array.from({ length: 30 }, () => p('[a]('.repeat(4000)))),
      ])
    );
  }, 120_000);
});

describe('any article', () => {
  const random = (seed: number) => () => {
    seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;

    return seed / 2_147_483_648;
  };

  const WORDS = [
    'Bern',
    'a*b',
    '_x_',
    '**',
    '1. August',
    '- nein',
    '# 7',
    '> 3',
    '[a](b)',
    '[[block 1]]',
    '<b>',
    '&amp;',
    'https://example.com/a_b',
    '`',
    '``',
    '~~',
    '«ja»',
    '“so”',
    '(x)',
    '!',
    '\\',
    '|',
    '---',
    '===',
    '\u00a0',
    'm²',
    '😀',
    '    ',
    ' ',
    'a@example.com',
    '```',
    '+',
    '=',
    ':',
    '<!-- -->',
    'CO₂',
    '1)',
  ];
  const MARK_TYPES = [
    'bold',
    'italic',
    'strike',
    'underline',
    'subscript',
    'superscript',
    'code',
    'highlight',
  ];

  const articleOf = (seed: number): StoredBlock[] => {
    const next = random(seed);
    const pick = <T>(values: T[]) => values[Math.floor(next() * values.length)];
    const many = <T>(max: number, make: () => T, min = 0) =>
      Array.from({ length: min + Math.floor(next() * (max - min + 1)) }, make);

    const inline = (): RichTextNode => {
      if (next() < 0.08) {
        return { type: 'hardBreak' };
      }

      const marks = many(2, () => ({ type: pick(MARK_TYPES) })).filter(
        ({ type }, index, all) =>
          all.findIndex(other => other.type === type) === index
      );

      return {
        type: 'text',
        text: many(4, () => pick(WORDS), 1).join(pick([' ', '', ' '])),
        marks: [
          ...(next() < 0.15 ?
            [
              {
                type: 'link',
                attrs: {
                  href: pick([
                    'https://example.com/(a)',
                    '/a?b=1&c=2',
                    'mailto:a@example.com',
                  ]),
                },
              },
            ]
          : []),
          ...(next() < 0.05 ?
            [{ type: 'textStyle', attrs: { color: 'red' } }]
          : []),
          ...marks,
        ],
      };
    };
    const paragraph = (): RichTextNode => ({
      type: 'paragraph',
      attrs: { textAlign: pick([null, null, 'center']) },
      content: many(4, inline),
    });
    const item = (depth: number): RichTextNode => ({
      type: 'listItem',
      content: [
        paragraph(),
        ...(next() < 0.3 && depth < 2 ? [node(depth + 1)] : []),
      ],
    });
    const node = (depth = 0): RichTextNode => {
      const kind =
        depth ?
          pick(['list', 'list', 'p'])
        : pick([
            'p',
            'p',
            'p',
            'h',
            'list',
            'quote',
            'code',
            'hr',
            'table',
            'video',
          ]);

      switch (kind) {
        case 'h':
          return {
            type: 'heading',
            attrs: { level: 1 + Math.floor(next() * 4) },
            content: many(2, inline, 1),
          };
        case 'list':
          return {
            type: pick(['bulletList', 'orderedList']),
            attrs: { start: pick([1, 1, 4]) },
            content: many(3, () => item(depth), 1),
          };
        case 'quote':
          return { type: 'blockquote', content: many(2, paragraph, 1) };
        case 'code':
          return {
            type: 'codeBlock',
            attrs: { language: pick([null, 'js']) },
            content: [
              { type: 'text', text: many(5, () => pick(WORDS)).join('\n') },
            ],
          };
        case 'hr':
          return { type: 'horizontalRule' };
        case 'table':
          return {
            type: 'table',
            content: ['tableHeader', 'tableCell', 'tableCell'].map(type => ({
              type: 'tableRow',
              content: [1, 2].map(() => ({
                type,
                attrs: { colspan: 1, rowspan: 1, colwidth: null },
                content: [paragraph()],
              })),
            })),
          };
        case 'video':
          return { type: 'video', attrs: { src: pick(WORDS) } };
        default:
          return paragraph();
      }
    };

    return many(6, (): StoredBlock =>
      next() < 0.6 ?
        {
          ...rich(...many(5, () => node())),
          disabled: next() < 0.1,
          blockStyle: next() < 0.1 ? 'x' : null,
        }
      : pick([image, quote, title])
    );
  };

  it('is saved unchanged when nothing in its text was changed', () => {
    for (let seed = 1; seed <= 400; seed++) {
      const blocks = articleOf(seed);
      const text = renderBlocks(blocks);

      expect({
        seed,
        patch: patchFromMarkdown(text, blocks).blockPatch,
      }).toEqual({
        seed,
        patch: blocks.map((_, keep) => ({ keep })),
      });
    }
  }, 60_000);

  it('keeps every other block when a paragraph is added at the end', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const blocks = [...articleOf(seed), image];
      const { blockPatch } = patchFromMarkdown(
        `${renderBlocks(blocks)}\n\nNeu`,
        blocks
      );

      expect({ seed, blockPatch }).toEqual({
        seed,
        blockPatch: [
          ...blocks.map((_, keep) => ({ keep })),
          { content: { richText: { richText: doc(p('Neu')) } } },
        ],
      });
    }
  }, 60_000);
});

describe('the time a long article takes', () => {
  const entries = () => vi.spyOn(vm.Script.prototype, 'runInContext');
  const long = (words: string, count = 2000) =>
    rich(
      ...Array.from({ length: count }, (_, n) => p(`Absatz ${n} ${words}.`))
    );
  const usedUp = () => {
    const within = timeLimit(20);
    const until = performance.now() + 30;

    while (performance.now() < until);

    return within;
  };

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('converts many paragraphs at once', () => {
    const entered = entries();
    const text = renderBlocks([title, long('auf einmal')]);

    expect(text).toContain('\n\nAbsatz 1999 auf einmal.');
    expect(entered.mock.calls.length).toBeLessThanOrEqual(50);
  }, 60_000);

  it('still gives a paragraph that takes too long its own line among many', () => {
    const blocks = [title, long('mit Falle', 300)];

    blocks[1].richText?.content?.splice(134, 1, p('[a]('.repeat(4000)));

    const text = renderBlocks(blocks);

    expect(text).toContain(
      '\n\nAbsatz 133 mit Falle.\n\n[[block 1.134: paragraph – [a]('
    );
    expect(text).toContain(']]\n\nAbsatz 135 mit Falle.');
    expect(text).toMatch(/\n\nAbsatz 299 mit Falle\.$/);
  }, 60_000);

  it('does not convert the stored paragraphs again for the same blocks', () => {
    const blocks = [title, long('nur einmal', 600)];
    const text = renderBlocks(blocks);
    const entered = entries();

    expect(renderBlocks(blocks)).toBe(text);
    expect(entered).not.toHaveBeenCalled();
    expect(patchFromMarkdown(text, blocks).blockPatch).toEqual([
      { keep: 0 },
      { keep: 1 },
    ]);
    expect(entered.mock.calls.length).toBeLessThanOrEqual(5);
  }, 60_000);

  it('reads many new paragraphs at once', () => {
    const entered = entries();
    const { blockPatch } = patchFromMarkdown(
      Array.from({ length: 1000 }, (_, n) => `Absatz ${n} neu.`).join('\n\n'),
      []
    );

    expect(blockPatch).toHaveLength(1);
    expect(entered.mock.calls.length).toBeLessThanOrEqual(50);
  }, 60_000);

  it('shows what a block shows now, though its article was not changed', () => {
    const poll = (question: string): StoredBlock => ({
      __typename: 'PollBlock',
      poll: { question },
    });

    expect(
      renderBlocks([title, long('mit Umfrage', 60), poll('Mehr Velowege?')])
    ).toContain('[[block 2: poll – Mehr Velowege?]]');
    expect(
      renderBlocks([title, long('mit Umfrage', 60), poll('Mehr Busse?')])
    ).toContain('[[block 2: poll – Mehr Busse?]]');
  });

  it('takes no more time than it was given', () => {
    expect(renderBlocks([rich(p('a'), p('b'))], usedUp())).toBe(
      '[[block 0.0: paragraph – a]]\n\n[[block 0.1: paragraph – b]]'
    );
    expect(() => patchFromMarkdown('Neu.', [], {}, usedUp())).toThrow(
      /takes too long/
    );
  });
});
