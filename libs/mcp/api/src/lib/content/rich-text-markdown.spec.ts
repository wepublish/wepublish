import {
  canonical,
  MarkdownRefused,
  markdownOf,
  nodesOf,
  plainText,
  RichTextNode,
} from './rich-text-markdown';

const text = (value: string, ...marks: string[]): RichTextNode => ({
  type: 'text',
  text: value,
  ...(marks.length && { marks: marks.map(type => ({ type })) }),
});
const link = (value: string, href: string): RichTextNode => ({
  type: 'text',
  text: value,
  marks: [{ type: 'link', attrs: { href } }],
});
const p = (...content: RichTextNode[]): RichTextNode => ({
  type: 'paragraph',
  content,
});
const item = (...content: RichTextNode[]): RichTextNode => ({
  type: 'listItem',
  content,
});
const cell = (type: string, value: string): RichTextNode => ({
  type,
  attrs: { colspan: 1, rowspan: 1, colwidth: null },
  content: [p(text(value))],
});

describe('rich text as Markdown', () => {
  const pairs: [string, RichTextNode, string][] = [
    ['a paragraph', p(text('Guten Tag')), 'Guten Tag'],
    [
      'marks',
      p(
        text('Ein '),
        text('fettes', 'bold'),
        text(' und '),
        text('kursives', 'italic'),
        text(' und '),
        text('beides', 'bold', 'italic'),
        text(' Wort, '),
        text('weg', 'strike')
      ),
      'Ein **fettes** und *kursives* und ***beides*** Wort, ~~weg~~',
    ],
    [
      'marks Markdown has no sign for',
      p(
        text('unter', 'underline'),
        text(' H'),
        text('2', 'subscript'),
        text('O m'),
        text('2', 'superscript')
      ),
      '<u>unter</u> H<sub>2</sub>O m<sup>2</sup>',
    ],
    [
      'a link',
      p(text('Mehr bei '), link('Bajour', 'https://bajour.ch/a'), text('.')),
      'Mehr bei [Bajour](https://bajour.ch/a).',
    ],
    [
      'a link with a bracket in its address',
      p(link('Wiki', 'https://de.wikipedia.org/wiki/Bern_(Stadt)')),
      '[Wiki](<https://de.wikipedia.org/wiki/Bern_(Stadt)>)',
    ],
    [
      'a heading',
      {
        type: 'heading',
        attrs: { level: 2, id: 'ein-titel' },
        content: [text('Ein Titel')],
      },
      '## Ein Titel',
    ],
    [
      'a line break',
      p(text('Zeile 1'), { type: 'hardBreak' }, text('Zeile 2')),
      'Zeile 1\\\nZeile 2',
    ],
    [
      'a nested list',
      {
        type: 'bulletList',
        content: [
          item(p(text('A')), {
            type: 'orderedList',
            content: [item(p(text('eins'))), item(p(text('zwei')))],
          }),
          item(p(text('B'))),
        ],
      },
      '- A\n  1. eins\n  2. zwei\n- B',
    ],
    [
      'a numbered list that starts later',
      {
        type: 'orderedList',
        attrs: { start: 3 },
        content: [item(p(text('drei'))), item(p(text('vier')))],
      },
      '3. drei\n4. vier',
    ],
    [
      'a quote',
      { type: 'blockquote', content: [p(text('Eins')), p(text('Zwei'))] },
      '> Eins\n>\n> Zwei',
    ],
    [
      'code',
      {
        type: 'codeBlock',
        attrs: { language: 'js' },
        content: [text('a *b*\n\nc')],
      },
      '```js\na *b*\n\nc\n```',
    ],
    ['a rule', { type: 'horizontalRule' }, '---'],
    [
      'a table',
      {
        type: 'table',
        content: [
          {
            type: 'tableRow',
            content: [cell('tableHeader', 'Jahr'), cell('tableHeader', 'Abos')],
          },
          {
            type: 'tableRow',
            content: [cell('tableCell', '2025'), cell('tableCell', '1|2')],
          },
        ],
      },
      '| Jahr | Abos |\n| --- | --- |\n| 2025 | 1\\|2 |',
    ],
  ];

  it.each(pairs)('writes %s', (_name, node, markdown) => {
    expect(markdownOf(node)).toBe(markdown);
  });

  it.each(pairs)('reads %s back', (_name, node, markdown) => {
    expect(nodesOf(markdown).map(canonical)).toEqual([canonical(node)]);
  });

  it.each([
    '5 * 3 * 2 = 30',
    'snake_case_name und __init__',
    '# kein Titel',
    '- keine Liste',
    '1. August',
    '> kein Zitat',
    'Text mit [Klammern](und mehr)',
    '[[block 3: kein Platzhalter]]',
    '<b>kein HTML</b> & &amp; 3 < 4',
    'www.example.com und a@example.com',
    'Ende mit \\',
    '`kein Code`',
    '~~nicht weg~~',
    '---',
    '| a | b |',
    '    vier Leerzeichen',
    '«Guillemets», ’ und – Gedankenstrich',
  ])('keeps the literal text %j', value => {
    const markdown = markdownOf(p(text(value)));

    expect(markdown).not.toBeNull();
    expect(nodesOf(markdown as string).map(plainText)).toEqual([value.trim()]);
    expect(nodesOf(markdown as string).map(canonical)).toEqual([
      canonical(p(text(value))),
    ]);
  });

  it('does not put spaces inside the stars', () => {
    expect(
      markdownOf(
        p(text('Das ist ', 'bold'), text('wichtig'), text(' hier', 'bold'))
      )
    ).toBe('**Das ist** wichtig **hier**');
  });

  it.each([
    [[text('Wort', 'bold'), text('teil')]],
    [[text('«Zitat»', 'bold'), text('danach')]],
    [[text('a', 'italic'), text('b', 'bold'), text('c', 'italic', 'bold')]],
    [[text('vor'), text('(x)', 'italic'), text('nach')]],
  ])('reads back marks next to letters: %j', content => {
    const markdown = markdownOf(p(...content));

    expect(nodesOf(markdown as string).map(canonical)).toEqual([
      canonical(p(...content)),
    ]);
  });

  it('gives a new heading the anchor the editor would give it', () => {
    expect(nodesOf('## Über uns')).toEqual([
      {
        type: 'heading',
        attrs: { level: 2, id: expect.stringMatching(/^ue?ber-uns$/) },
        content: [text('Über uns')],
      },
    ]);
  });

  it.each([
    ['an unknown node', { type: 'video', attrs: { src: 'x' } }],
    [
      'a list with one inside',
      { type: 'bulletList', content: [item({ type: 'video' })] },
    ],
    [
      'a table with merged cells',
      {
        type: 'table',
        content: [
          {
            type: 'tableRow',
            content: [{ ...cell('tableHeader', 'a'), attrs: { colspan: 2 } }],
          },
        ],
      },
    ],
  ])('says that it cannot write %s', (_name, node) => {
    expect(markdownOf(node as RichTextNode)).toBeNull();
  });

  it('does not count looks as a difference, but says that they are there', () => {
    const plain = p(text('Text'));
    const styled: RichTextNode = {
      type: 'paragraph',
      attrs: { textAlign: 'center' },
      content: [
        {
          type: 'text',
          text: 'Text',
          marks: [{ type: 'textStyle', attrs: { color: 'red' } }],
        },
      ],
    };

    expect(markdownOf(styled)).toBe('Text');
    expect(canonical(styled)).toEqual(canonical(plain));
  });

  it('leaves empty paragraphs out', () => {
    expect(markdownOf(p())).toBe('');
    expect(markdownOf({ type: 'paragraph' })).toBe('');
  });

  it('reads what language models write', () => {
    expect(
      nodesOf(
        '### Titel ###\n\n* a\n* b\n\n1) x\n\n__fett__ _kursiv_ &amp; &nbsp;x<br>neu\n\nweich\numbrochen'
      ).map(canonical)
    ).toEqual(
      [
        { type: 'heading', attrs: { level: 3 }, content: [text('Titel')] },
        {
          type: 'bulletList',
          content: [item(p(text('a'))), item(p(text('b')))],
        },
        { type: 'orderedList', content: [item(p(text('x')))] },
        p(
          text('fett', 'bold'),
          text(' '),
          text('kursiv', 'italic'),
          text(' &  x'),
          { type: 'hardBreak' },
          text('neu')
        ),
        p(text('weich umbrochen')),
      ].map(canonical)
    );
  });

  it('keeps the boxes of a task list as text', () => {
    expect(nodesOf('- [x] erledigt\n- [ ] offen').map(canonical)).toEqual([
      canonical({
        type: 'bulletList',
        content: [item(p(text('[x] erledigt'))), item(p(text('[ ] offen')))],
      }),
    ]);
  });

  it('turns a bare address into a link', () => {
    expect(nodesOf('Siehe https://bajour.ch/a.').map(canonical)).toEqual([
      canonical(
        p(
          text('Siehe '),
          link('https://bajour.ch/a', 'https://bajour.ch/a'),
          text('.')
        )
      ),
    ]);
  });

  it.each([
    ['![Bild](https://example.com/a.png)', 'image'],
    ['<script>alert(1)</script>', 'HTML'],
    ['Text <span style="color:red">x</span>', 'HTML'],
    ['<iframe src="https://example.com"></iframe>', 'HTML'],
    ['[x](javascript:alert(1))', 'link'],
    ['[x](data:text/html,x)', 'link'],
    ['[x](&#106;avascript:alert(1))', 'link'],
  ])('refuses %s', (markdown, word) => {
    expect(() => nodesOf(markdown)).toThrow(MarkdownRefused);
    expect(() => nodesOf(markdown)).toThrow(word);
  });

  it.each([
    'https://example.com',
    'mailto:redaktion@example.com',
    'tel:+41315550000',
    '/a/artikel',
    '#absatz',
  ])('takes a link to %s', href => {
    expect(nodesOf(`[x](${href})`)[0].content?.[0].marks).toEqual([
      { type: 'link', attrs: { href } },
    ]);
  });

  it('is done with a hostile text in a moment', () => {
    const started = Date.now();

    for (const part of ['[', '*', '_a', '> ', '- ', '`', '<u>', '|a']) {
      try {
        nodesOf(part.repeat(2_000));
      } catch (error) {
        expect(error).toBeInstanceOf(MarkdownRefused);
      }
    }

    expect(Date.now() - started).toBeLessThan(8_000);
  });
});
