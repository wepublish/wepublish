import { LetterAddress } from './letter-provider/letter-provider.interface';
import {
  composeLetter,
  extractLetterBody,
  formatAddressLines,
} from './letter-renderer';

const recipient: LetterAddress = {
  name: 'Jane Doe',
  street: 'Musterstrasse',
  number: '7',
  zip: '8000',
  city: 'Zürich',
  country: 'CH',
};

describe('formatAddressLines', () => {
  it('joins street and number and drops empty lines', () => {
    expect(formatAddressLines(recipient)).toEqual([
      'Jane Doe',
      'Musterstrasse 7',
      '8000 Zürich',
      'Schweiz',
    ]);
  });

  // Swiss Post: who, further designation, street, P.O. box, postcode + town.
  it('prints the addition under the name and the P.O. box under the street', () => {
    expect(
      formatAddressLines({
        ...recipient,
        name: 'Gewerkschaft Muster',
        addition: 'Kommunikation und Kampagnen',
        pobox: 'Postfach',
      })
    ).toEqual([
      'Gewerkschaft Muster',
      'Kommunikation und Kampagnen',
      'Musterstrasse 7',
      'Postfach',
      '8000 Zürich',
      'Schweiz',
    ]);
  });

  it('breaks a name too long for the window between two words', () => {
    expect(
      formatAddressLines({
        ...recipient,
        name: 'Evangelisch-reformierte Landeskirche des Kantons Zürich',
      })
    ).toEqual([
      'Evangelisch-reformierte Landeskirche des',
      'Kantons Zürich',
      'Musterstrasse 7',
      '8000 Zürich',
      'Schweiz',
    ]);
  });

  it('breaks a long addition the same way', () => {
    expect(
      formatAddressLines({
        ...recipient,
        addition:
          'Zentrum für sehr ausführlich benannte Wissenschaften der Universität',
      }).slice(1, 3)
    ).toEqual([
      'Zentrum für sehr ausführlich benannte',
      'Wissenschaften der Universität',
    ]);
  });

  // Measured, not counted: 43 letters of this kind fit the window, 31 wide
  // ones fill it.
  it('keeps a name on one line as long as the window holds it', () => {
    expect(
      formatAddressLines({
        ...recipient,
        name: 'SKF Schweizerischer Katholischer Frauenbund',
      })[0]
    ).toBe('SKF Schweizerischer Katholischer Frauenbund');
  });

  it('breaks a word no line can hold and cuts after the second line', () => {
    const lines = formatAddressLines({ ...recipient, name: 'A'.repeat(100) });

    expect(lines.slice(0, 2)).toEqual(['A'.repeat(31), 'A'.repeat(31)]);
    expect(lines).toHaveLength(5);
  });

  it('measures a letter it has no width for as a wide one', () => {
    const lines = formatAddressLines({ ...recipient, name: 'Ж'.repeat(40) });

    expect(lines.slice(0, 2)).toEqual(['Ж'.repeat(25), 'Ж'.repeat(15)]);
  });

  // Pingen takes six lines at most, and a seventh would be cut off by the
  // window. With a street on the letter the P.O. box is what it can do without.
  it('leaves the P.O. box out when the address would run to seven lines', () => {
    expect(
      formatAddressLines({
        ...recipient,
        name: 'Evangelisch-reformierte Landeskirche des Kantons Zürich',
        addition: 'Abteilung Lebenswelten',
        pobox: 'Postfach',
      })
    ).toEqual([
      'Evangelisch-reformierte Landeskirche des',
      'Kantons Zürich',
      'Abteilung Lebenswelten',
      'Musterstrasse 7',
      '8000 Zürich',
      'Schweiz',
    ]);
  });

  it('shortens the addition before anything the post needs', () => {
    const lines = formatAddressLines({
      ...recipient,
      name: 'Evangelisch-reformierte Landeskirche des Kantons Zürich',
      addition:
        'Zentrum für sehr ausführlich benannte Wissenschaften der Universität',
    });

    expect(lines).toEqual([
      'Evangelisch-reformierte Landeskirche des',
      'Kantons Zürich',
      'Zentrum für sehr ausführlich benannte',
      'Musterstrasse 7',
      '8000 Zürich',
      'Schweiz',
    ]);
  });

  it('never leaves out the P.O. box of an address without a street', () => {
    const lines = formatAddressLines({
      name: 'Evangelisch-reformierte Landeskirche des Kantons Zürich',
      addition:
        'Zentrum für sehr ausführlich benannte Wissenschaften der Universität',
      pobox: 'Postfach 12',
      zip: '8000',
      city: 'Zürich',
      country: 'CH',
    });

    expect(lines).toHaveLength(6);
    expect(lines).toContain('Postfach 12');
  });

  it('spells out the country pingen would not recognise as a code', () => {
    expect(formatAddressLines({ ...recipient, country: 'DE' })).toContain(
      'Deutschland'
    );
  });

  it('keeps an unknown country as given rather than dropping the line', () => {
    expect(formatAddressLines({ ...recipient, country: 'ZZ' })).toContain('ZZ');
  });
});

describe('composeLetter', () => {
  const base = {
    template: { htmlContent: '<p>Hallo {{user_firstName}}</p>' },
    data: { user: { firstName: 'Jane' } },
    recipient,
    addressPosition: 'left' as const,
  };

  it('renders placeholders with the shared template engine', () => {
    expect(composeLetter(base)).toContain('<p>Hallo Jane</p>');
  });

  it('breaks the lines of an address block written into the text', () => {
    expect(
      composeLetter({
        ...base,
        template: { htmlContent: '<p>{{user_address_block}}</p>' },
        data: {
          user: { name: 'Doe', address: { zipCode: '8000', city: 'Zürich' } },
        },
      })
    ).toContain('<p>Doe<br>8000 Zürich</p>');
  });

  it('puts the address window on the left by default', () => {
    expect(composeLetter(base)).toContain('left: 22mm');
  });

  it('moves the address window for a right window envelope', () => {
    expect(composeLetter({ ...base, addressPosition: 'right' })).toContain(
      'left: 118mm'
    );
  });

  it('puts the address into the zone pingen reserves for it', () => {
    expect(composeLetter(base)).toContain('top: 60mm');
  });

  it('keeps the body out of the franking zone', () => {
    // 90mm from the sheet top, minus the 20mm the page margin already takes.
    expect(composeLetter(base)).toContain('padding-top: 70mm');
  });

  it('fits a body authored wider than the column into it', () => {
    const html = composeLetter({
      ...base,
      template: {
        htmlContent:
          '<table width="780" style="width: 780px; max-width: 780px;"><tr><td>Hallo</td></tr></table>',
      },
    });

    expect(html).toMatch(
      /\.content table,\s*\.content img,\s*\.content div\s*\{\s*max-width: 100% !important;/
    );
    expect(html).toMatch(
      /\.content table:not\(\[width\$="%"\]\):not\(\[style\*="%"\]\) \{\s*width: auto !important;/
    );
  });

  it('never lets the body widen the sheet and shrink the address window with it', () => {
    expect(composeLetter(base)).toMatch(/\.sheet \{[^}]*overflow: clip;/);
  });

  it('prints no stationery without a layout', () => {
    const html = composeLetter(base);

    expect(html).not.toContain('letter-header');
    expect(html).not.toContain('letter-footer');
  });

  it('keeps the text clear of the top and bottom edge on every page without a layout', () => {
    const html = composeLetter(base);

    // thead and tfoot repeat per page: a text running onto a second page
    // starts below the margin there too, not at the sheet edge.
    expect(html).toMatch(/<thead>[\s\S]*height: 20mm[\s\S]*<\/thead>/);
    expect(html).toMatch(/<tfoot>[\s\S]*height: 20mm[\s\S]*<\/tfoot>/);
  });

  it('keeps page breaks out of the worst places of the authored text only', () => {
    const html = composeLetter(base);

    expect(html).toMatch(/\.content \{[^}]*orphans: 2;[^}]*widows: 2;/);
    expect(html).toMatch(/\.content h1,[^{]*\{[^}]*break-after: avoid/);
    expect(html).toMatch(/\.content tr,[^{]*\{[^}]*break-inside: avoid/);
    // The table carrying the whole text has to break across pages.
    expect(html).not.toMatch(/(?<!\.content )\btr\s*[,{]/);
  });

  it('prints the recipient into the address window', () => {
    expect(composeLetter(base)).toContain('8000 Zürich');
  });

  it('prints up to five address lines in the usual size', () => {
    expect(composeLetter(base)).toMatch(
      /\.address-window \{[^}]*font-size: 11pt;[^}]*line-height: 1\.25;/
    );
  });

  // Six lines of 11pt are taller than the zone pingen reads; the last one
  // (the country) would be cut off.
  it('sets six address lines smaller so that all fit the window', () => {
    const html = composeLetter({
      ...base,
      recipient: { ...recipient, addition: 'Redaktion', pobox: 'Postfach' },
    });

    expect(html).toMatch(
      /\.address-window \{[^}]*font-size: 10pt;[^}]*line-height: 1\.15;/
    );
    expect(html).toContain('<div>Postfach</div>');
  });

  it('escapes the address so a name cannot inject markup', () => {
    const html = composeLetter({
      ...base,
      recipient: { ...recipient, name: '<script>alert(1)</script>' },
    });

    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
  });
});

describe('composeLetter with a layout', () => {
  const layout = {
    headerHtml: '<div class="logo">Zwölf</div>',
    footerHtml: '<div>Konto {{user_firstName}}</div>',
    headerHeightMm: 30,
    footerHeightMm: 20,
  };
  const base = {
    template: { htmlContent: '<p>Hallo</p>' },
    data: { user: { firstName: 'Jane' } },
    recipient,
    addressPosition: 'left' as const,
    layout,
  };

  it('prints the header and footer on every page as fixed bands', () => {
    const html = composeLetter(base);

    expect(html).toContain('<div class="logo">Zwölf</div>');
    expect(html).toMatch(/\.letter-header \{[^}]*position: fixed/);
    expect(html).toMatch(/\.letter-header \{[^}]*height: 30mm/);
    expect(html).toMatch(/\.letter-footer \{[^}]*position: fixed/);
    expect(html).toMatch(/\.letter-footer \{[^}]*height: 20mm/);
  });

  it('keeps the flowing text out of both bands on every page', () => {
    const html = composeLetter(base);

    // thead and tfoot repeat per page, so their spacers do the reserving.
    expect(html).toMatch(/<thead>[\s\S]*height: 35mm[\s\S]*<\/thead>/);
    expect(html).toMatch(/<tfoot>[\s\S]*height: 25mm[\s\S]*<\/tfoot>/);
  });

  it.each([
    ['thinner than the page margin', 8],
    ['of no height', 0],
  ])('keeps the page margin next to a band %s', (_, heightMm) => {
    const html = composeLetter({
      ...base,
      layout: { ...layout, headerHeightMm: heightMm, footerHeightMm: heightMm },
    });

    expect(html).toMatch(/<thead>[\s\S]*height: 20mm[\s\S]*<\/thead>/);
    expect(html).toMatch(/<tfoot>[\s\S]*height: 20mm[\s\S]*<\/tfoot>/);
    expect(html).toContain('padding-top: 70mm');
  });

  it('prints no band of no height', () => {
    const html = composeLetter({
      ...base,
      layout: { ...layout, headerHeightMm: 0, footerHeightMm: 0 },
    });

    expect(html).not.toContain('letter-header');
    expect(html).not.toContain('letter-footer');
  });

  it('leaves the address window and the first body line where pingen expects them', () => {
    const html = composeLetter(base);

    expect(html).toContain('top: 60mm');
    // 90mm from the sheet top, minus the 35mm the header spacer already takes.
    expect(html).toContain('padding-top: 55mm');
  });

  it('renders placeholders in the stationery with the same data as the body', () => {
    expect(composeLetter(base)).toContain('<div>Konto Jane</div>');
  });

  it('takes over only the body of a header pasted as a whole document', () => {
    const html = composeLetter({
      ...base,
      layout: {
        ...layout,
        headerHtml: '<!DOCTYPE html><html><body><b>Kopf</b></body></html>',
      },
    });

    expect(html).toContain('<b>Kopf</b>');
    expect(html.match(/<!doctype html>/gi)).toHaveLength(1);
  });

  it('caps a band at the height that keeps clear of the franking zone', () => {
    const html = composeLetter({
      ...base,
      layout: { ...layout, headerHeightMm: 80, footerHeightMm: 80 },
    });

    expect(html).toMatch(/\.letter-header \{[^}]*height: 40mm/);
    expect(html).toMatch(/\.letter-footer \{[^}]*height: 40mm/);
  });
});

describe('extractLetterBody', () => {
  it('takes over only what the author wrote', () => {
    expect(
      extractLetterBody(
        '<!DOCTYPE html><html><head><style>p{}</style></head><body><div class="mail-body"><p>Hallo</p></div></body></html>'
      )
    ).toBe('<div class="mail-body"><p>Hallo</p></div>');
  });

  it('passes a fragment through untouched', () => {
    expect(extractLetterBody('<p>Hallo</p>')).toBe('<p>Hallo</p>');
  });

  it('does not nest a document inside the print sheet', () => {
    const html = composeLetter({
      template: {
        htmlContent: '<!DOCTYPE html><html><body><p>Hallo</p></body></html>',
      },
      data: {},
      recipient,
      addressPosition: 'left',
    });

    expect(html.match(/<!doctype html>/gi)).toHaveLength(1);
    expect(html).toContain('<p>Hallo</p>');
  });
});
