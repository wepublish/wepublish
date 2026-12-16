import {
  compileMerge,
  MergeScope,
  MergeSyntaxError,
  mergeTagsOf,
  renderMerge,
} from './merge-engine';

const scope = (overrides: Partial<MergeScope> = {}): MergeScope => ({
  fields: { FNAME: 'Jane', LNAME: 'Doe' },
  system: {},
  ...overrides,
});

const html = (source: string, values: Partial<MergeScope> = {}) =>
  renderMerge(compileMerge(source, 'html'), scope(values));

describe('compileMerge', () => {
  it('splits text and tags', () => {
    const template = compileMerge('<p>Hallo *|FNAME|*!</p>', 'html');

    expect(template.nodes).toEqual([
      { type: 'text', text: '<p>Hallo ' },
      {
        type: 'tag',
        tag: { kind: 'value', name: 'FNAME' },
        context: 'htmlText',
        raw: '*|FNAME|*',
      },
      { type: 'text', text: '!</p>' },
    ]);
  });

  it('reads the seam of an empty first branch as two tags', () => {
    const template = compileMerge(
      '*|INTERESTED:Kundschaft:Stammkundschaft|**|ELSE:|*<p>x</p>*|END:INTERESTED|*',
      'html'
    );

    expect(template.nodes).toEqual([
      expect.objectContaining({
        type: 'block',
        test: {
          kind: 'interested',
          category: 'Kundschaft',
          group: 'Stammkundschaft',
        },
        then: [],
        otherwise: [{ type: 'text', text: '<p>x</p>' }],
      }),
    ]);
  });

  it('nests conditions', () => {
    const template = compileMerge(
      '*|IF:FNAME=Jane|*a*|IFNOT:ARCHIVE_PAGE|*b*|END:IF|**|ELSE:|*c*|END:IF|*',
      'html'
    );

    expect(template.nodes).toHaveLength(1);
    expect(template.nodes[0]).toMatchObject({
      type: 'block',
      test: { kind: 'compare', name: 'FNAME', operator: '=', value: 'Jane' },
      then: [
        { type: 'text', text: 'a' },
        {
          type: 'block',
          test: { kind: 'present', name: 'ARCHIVE_PAGE', negate: true },
        },
      ],
      otherwise: [{ type: 'text', text: 'c' }],
    });
  });

  it('decodes the HTML entities React wrote into a tag', () => {
    const template = compileMerge(
      '*|IF:FIRMA=M&amp;C &quot;AG&quot;|*x*|END:IF|*',
      'html'
    );

    expect(template.nodes[0]).toMatchObject({
      test: { kind: 'compare', name: 'FIRMA', value: 'M&C "AG"' },
    });
  });

  it('leaves the entities of plain text alone', () => {
    const template = compileMerge('*|IF:FIRMA=M&amp;C|*x*|END:IF|*', 'plain');

    expect(template.nodes[0]).toMatchObject({
      test: { value: 'M&amp;C' },
    });
  });

  it('reads the list, the HTML and the internal tags', () => {
    const tags = mergeTagsOf(
      compileMerge(
        [
          '*|INLIST:0190F5A2B3C44D5E8F6A7B8C9D0E1F2A|*a*|END:INLIST|*',
          '*|HTML:LIST_ADDRESS_HTML|*',
          '<a href="*|WEP:LINK:3|*">x</a>',
          '*|WEP:OPEN|**|WEP:HONEYPOT|*',
        ].join(''),
        'html'
      )
    );

    expect(tags.map(({ tag, context }) => ({ tag, context }))).toEqual([
      {
        tag: { kind: 'inList', listId: '0190F5A2B3C44D5E8F6A7B8C9D0E1F2A' },
        context: 'htmlText',
      },
      { tag: { kind: 'html', name: 'LIST_ADDRESS_HTML' }, context: 'htmlText' },
      { tag: { kind: 'link', position: 3 }, context: 'htmlHref' },
      { tag: { kind: 'open' }, context: 'htmlText' },
      { tag: { kind: 'honeypot' }, context: 'htmlText' },
    ]);
  });

  it('marks tags in attributes', () => {
    const tags = mergeTagsOf(
      compileMerge(
        '<img alt="*|FNAME|*" src="x.png"><a href="*|UNSUB|*">Abmelden</a>',
        'html'
      )
    );

    expect(tags.map(({ tag, context }) => [tag, context])).toEqual([
      [{ kind: 'value', name: 'FNAME' }, 'htmlAttribute'],
      [{ kind: 'value', name: 'UNSUB' }, 'htmlHref'],
    ]);
  });

  it('marks tags in the subject and the text part', () => {
    expect(
      mergeTagsOf(compileMerge('Hallo *|FNAME|*', 'subject')).map(
        ({ context }) => context
      )
    ).toEqual(['subject']);
    expect(
      mergeTagsOf(compileMerge('Hallo *|FNAME|*', 'plain')).map(
        ({ context }) => context
      )
    ).toEqual(['plain']);
  });

  it('reads tags inside comments and styles as text', () => {
    const tags = mergeTagsOf(
      compileMerge('<!-- *|FNAME|* --><style>a{}</style><p>x</p>', 'html')
    );

    expect(tags.map(({ context }) => context)).toEqual(['htmlText']);
  });

  it.each([
    [
      '*|IF:FNAME=Jane|*a',
      'Bedingung «*|IF:FNAME=Jane|*» wird nicht geschlossen',
    ],
    ['a*|END:IF|*', '«*|END:IF|*» schliesst keine offene Bedingung'],
    [
      '*|IF:FNAME=Jane|*a*|END:INTERESTED|*',
      '«*|END:INTERESTED|*» schliesst keine offene Bedingung',
    ],
    ['*|ELSE:|*', '«*|ELSE:|*» steht ausserhalb einer Bedingung'],
    [
      '*|IF:FNAME=Jane|*a*|ELSE:|*b*|ELSE:|*c*|END:IF|*',
      'Bedingung «*|IF:FNAME=Jane|*» hat mehr als ein «*|ELSE:|*»',
    ],
    ['Hallo *|FNAME', 'Merge-Tag «*|FNAME» wird nicht geschlossen'],
    ['*|fname|*', 'Unbekannter Merge-Tag «*|fname|*»'],
    ['*|ELSEIF:FNAME=Jane|*', 'Unbekannter Merge-Tag «*|ELSEIF:FNAME=Jane|*»'],
    ['*|INLIST:abc|*x*|END:INLIST|*', 'Unbekannter Merge-Tag «*|INLIST:abc|*»'],
    [
      '<a href="*|IF:FNAME=Jane|*x*|END:IF|*">x</a>',
      'Bedingung «*|IF:FNAME=Jane|*» steht in einem HTML-Attribut',
    ],
  ])('refuses %s', (source, message) => {
    expect(() => compileMerge(source, 'html')).toThrow(
      new MergeSyntaxError(message)
    );
  });
});

describe('renderMerge', () => {
  describe('HTML text', () => {
    it('escapes field values', () => {
      expect(
        html('<p>*|FNAME|*</p>', { fields: { FNAME: '<b>Müller & Co</b>' } })
      ).toBe('<p>&lt;b&gt;Müller &amp; Co&lt;/b&gt;</p>');
    });

    it('breaks lines of a value', () => {
      expect(
        html('<p>*|LIST:ADDRESS|*</p>', {
          system: { 'LIST:ADDRESS': 'Verlag\nGasse 1\n3000 Bern' },
        })
      ).toBe('<p>Verlag<br>Gasse 1<br>3000 Bern</p>');
    });

    it('inserts HTML tags as HTML', () => {
      expect(
        html('<p>*|HTML:LIST_ADDRESS_HTML|*</p>', {
          html: {
            LIST_ADDRESS_HTML: { html: 'Verlag<br>Bern', text: 'Verlag\nBern' },
          },
        })
      ).toBe('<p>Verlag<br>Bern</p>');
    });

    it('leaves a tag it has no value for as it is', () => {
      expect(html('<p>*|UNSUB|* *|MMERGE9|*</p>')).toBe(
        '<p>*|UNSUB|* *|MMERGE9|*</p>'
      );
    });

    it('renders an empty field as nothing', () => {
      expect(html('<p>Hallo *|FNAME|*</p>', { fields: { FNAME: '' } })).toBe(
        '<p>Hallo </p>'
      );
    });
  });

  describe('HTML attributes', () => {
    it('escapes for the attribute', () => {
      expect(
        html('<img alt="*|FNAME|*">', { fields: { FNAME: '"><script>' } })
      ).toBe('<img alt="&quot;&gt;&lt;script&gt;">');
    });

    it('writes a safe whole href', () => {
      expect(
        html('<a href="*|UNSUB|*" style="x">Abmelden</a>', {
          system: { UNSUB: 'https://example.ch/newsletter/unsubscribe/a&b' },
        })
      ).toBe(
        '<a href="https://example.ch/newsletter/unsubscribe/a&amp;b" style="x">Abmelden</a>'
      );
    });

    it('accepts mailto', () => {
      expect(
        html('<a href="*|ABUSE_EMAIL|*">x</a>', {
          system: { ABUSE_EMAIL: 'mailto:info@example.ch' },
        })
      ).toBe('<a href="mailto:info@example.ch">x</a>');
    });

    it.each([
      ['javascript:alert(1)'],
      [''],
      ['/relative/path'],
      ['data:text/html,x'],
      ['https://'],
    ])('drops the link but keeps its text for %j', value => {
      const dropped = vi.fn();

      expect(
        html('<p><a href="*|LOGIN|*" target="_blank">Login</a></p>', {
          fields: { LOGIN: value },
          onDroppedLink: dropped,
        })
      ).toBe('<p><a target="_blank">Login</a></p>');
      expect(dropped).toHaveBeenCalledWith('*|LOGIN|*', value);
    });

    it('checks a href with a tag inside a fixed URL as a whole', () => {
      expect(
        html('<a href="https://example.ch/?a=1&amp;u=*|FNAME|*">x</a>')
      ).toBe('<a href="https://example.ch/?a=1&amp;u=Jane">x</a>');
      expect(html('<a href="*|FNAME|*/path">x</a>')).toBe('<a>x</a>');
    });

    it('leaves an href it cannot fill as it is', () => {
      expect(html('<a href="*|UNSUB|*">x</a>')).toBe(
        '<a href="*|UNSUB|*">x</a>'
      );
    });

    it('fills internal link tags', () => {
      expect(
        html('<a href="*|WEP:LINK:2|*">x</a>', {
          wep: {
            link: position => `https://nl.example.ch/nl/c/token-${position}`,
            open: '',
            honeypot: '',
          },
        })
      ).toBe('<a href="https://nl.example.ch/nl/c/token-2">x</a>');
    });

    it('inserts the pixel and the honeypot as HTML', () => {
      expect(
        html('<p>x</p>*|WEP:HONEYPOT|**|WEP:OPEN|*</body>', {
          wep: {
            link: () => '',
            open: '<img src="https://nl.example.ch/nl/o/t">',
            honeypot: '<a href="https://nl.example.ch/nl/c/h"></a>',
          },
        })
      ).toBe(
        '<p>x</p><a href="https://nl.example.ch/nl/c/h"></a><img src="https://nl.example.ch/nl/o/t"></body>'
      );
    });
  });

  describe('plain text', () => {
    const plain = (source: string, values: Partial<MergeScope> = {}) =>
      renderMerge(compileMerge(source, 'plain'), scope(values));

    it('writes values as they are, without control characters', () => {
      expect(
        plain('Hallo *|FNAME|*', { fields: { FNAME: 'M&C <x>\u0007\tA\nB' } })
      ).toBe('Hallo M&C <x>A\nB');
    });

    it('writes the text form of an HTML tag', () => {
      expect(
        plain('*|HTML:LIST_ADDRESS_HTML|*', {
          html: {
            LIST_ADDRESS_HTML: { html: 'Verlag<br>Bern', text: 'Verlag\nBern' },
          },
        })
      ).toBe('Verlag\nBern');
    });

    it('drops the pixel and the honeypot', () => {
      expect(
        plain('x*|WEP:OPEN|**|WEP:HONEYPOT|*', {
          wep: { link: () => 'l', open: '<img>', honeypot: '<a></a>' },
        })
      ).toBe('x');
    });
  });

  describe('subject', () => {
    it('removes line breaks and control characters, without escaping', () => {
      expect(
        renderMerge(
          compileMerge('Für *|FNAME|*', 'subject'),
          scope({ fields: { FNAME: 'M&C\r\nBcc: x@example.ch\u0000' } })
        )
      ).toBe('Für M&CBcc: x@example.ch');
    });
  });

  describe('conditions', () => {
    it.each([
      ['*|IF:FNAME=Jane|*ja*|END:IF|*', 'ja'],
      ['*|IF:FNAME=jane|*ja*|END:IF|*', ''],
      ['*|IF:FNAME!=Jane|*ja*|ELSE:|*nein*|END:IF|*', 'nein'],
      ['*|IF:FNAME|*ja*|END:IF|*', 'ja'],
      ['*|IFNOT:FNAME|*ja*|ELSE:|*nein*|END:IF|*', 'nein'],
      ['*|IF:EMPTY|*ja*|ELSE:|*nein*|END:IF|*', 'nein'],
      ['*|IF:EMPTY=|*ja*|END:IF|*', 'ja'],
    ])('%s gives %j', (source, expected) => {
      expect(html(source, { fields: { FNAME: 'Jane', EMPTY: '' } })).toBe(
        expected
      );
    });

    it('compares system values', () => {
      expect(
        html('*|IFNOT:ARCHIVE_PAGE|*Adresse*|END:IF|*', {
          system: { ARCHIVE_PAGE: '' },
        })
      ).toBe('Adresse');
      expect(
        html('*|IFNOT:ARCHIVE_PAGE|*Adresse*|END:IF|*', {
          system: { ARCHIVE_PAGE: '1' },
        })
      ).toBe('');
    });

    it('asks the scope about groups and lists', () => {
      const isInterested = vi.fn(
        (category: string, group: string) =>
          category === 'Kundschaft' && group === 'Stammkundschaft'
      );
      const isInList = vi.fn((id: string) => id.startsWith('01'));

      expect(
        html(
          [
            '*|INTERESTED:Kundschaft:Stammkundschaft|*a*|END:INTERESTED|*',
            '*|INTERESTED:Kundschaft:Neu|**|ELSE:|*b*|END:INTERESTED|*',
            '*|INLIST:0190F5A2B3C44D5E8F6A7B8C9D0E1F2A|*c*|END:INLIST|*',
            '*|INLIST:FF90F5A2B3C44D5E8F6A7B8C9D0E1F2A|**|ELSE:|*d*|END:INLIST|*',
          ].join(''),
          { isInterested, isInList }
        )
      ).toBe('abcd');
    });

    it('writes a condition it cannot decide back as it was', () => {
      const source =
        '*|INTERESTED:Kundschaft:Neu|**|ELSE:|*<p>*|FNAME|*</p>*|END:INTERESTED|*' +
        '*|IF:MMERGE9=x|*a*|ELSE:|*b*|END:IF|*';

      expect(html(source)).toBe(
        '*|INTERESTED:Kundschaft:Neu|**|ELSE:|*<p>Jane</p>*|END:INTERESTED|*' +
          '*|IF:MMERGE9=x|*a*|ELSE:|*b*|END:IF|*'
      );
    });

    it('writes back an undecided condition with the entities it came with', () => {
      const source = '*|IF:FIRMA=M&amp;C|*a*|END:IF|*';

      expect(html(source)).toBe(source);
    });
  });

  it('leaves the source of a template without tags untouched', () => {
    const source =
      '<!DOCTYPE html><html><head><style>a{color:red}</style></head>' +
      '<body><a href="https://example.ch/?a=1&amp;b=2" target="_blank">x</a>' +
      '<img src="x.png" alt="" width="1"/><br/></body></html>';

    expect(html(source)).toBe(source);
  });
});
