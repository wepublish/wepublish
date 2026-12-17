import { MarkdownRefused, RichTextNode } from './rich-text-markdown';
import {
  StoredBlock,
  patchFromMarkdown,
  renderBlocks,
} from './content-markdown';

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
      'changes the words of a block',
      markdown.replace('Keystone', 'Reuters'),
      'cannot be changed here',
    ],
    [
      'contains an image',
      `${markdown}\n\n![x](https://example.com/a.png)`,
      'image',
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
