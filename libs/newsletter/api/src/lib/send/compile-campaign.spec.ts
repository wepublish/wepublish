import { compileMerge, renderMerge } from '@wepublish/newsletter/email';
import { compileCampaignHtml, plainTemplate } from './compile-campaign';

const options = {
  websiteUrl: 'https://example.ch',
  utmCampaign: 'ausgabe-1',
  trackOpens: false,
  trackClicks: false,
};

const body = (inner: string) =>
  `<!DOCTYPE html><html><head></head><body style="margin:0">${inner}</body></html>`;

describe('compileCampaignHtml', () => {
  it('stores every absolute link and refers to it by position', () => {
    const { html, links, problems } = compileCampaignHtml(
      body(
        '<a href="https://example.ch/a" style="x">Artikel <b>A</b></a>' +
          '<a href="https://other.ch/b"><img src="i.png" alt="Bild B"></a>'
      ),
      options
    );

    expect(problems).toEqual([]);
    expect(html).toBe(
      body(
        '<a href="*|WEP:LINK:1|*" style="x">Artikel <b>A</b></a>' +
          '<a href="*|WEP:LINK:2|*"><img src="i.png" alt="Bild B"></a>'
      )
    );
    expect(links).toEqual([
      {
        position: 1,
        url: 'https://example.ch/a?utm_source=newsletter&utm_medium=email&utm_campaign=ausgabe-1',
        label: 'Artikel A',
      },
      { position: 2, url: 'https://other.ch/b', label: 'Bild B' },
    ]);
  });

  it.each([
    ['mailto:info@example.ch'],
    ['tel:+41310000000'],
    ['#top'],
    ['*|UNSUB|*'],
    ['*|ARCHIVE|*'],
    ['*|UPDATE_PROFILE|*'],
    ['*|LOGIN|*'],
    ['https://example.ch/login?u=*|USERID|*'],
  ])('leaves %s as it is', href => {
    const source = body(`<a href="${href}">x</a>`);
    const { html, links, problems } = compileCampaignHtml(source, options);

    expect(problems).toEqual([]);
    expect(links).toEqual([]);
    expect(html).toBe(source);
  });

  it('completes a protocol-relative link', () => {
    expect(
      compileCampaignHtml(body('<a href="//other.ch/x">x</a>'), options).links
    ).toEqual([{ position: 1, url: 'https://other.ch/x', label: 'x' }]);
  });

  it.each([
    ['/relative/path'],
    ['javascript:alert(1)'],
    ['data:text/html,x'],
    ['file:///etc/passwd'],
    ['ftp://example.ch/x'],
    ['https://'],
  ])('refuses %s', href => {
    expect(
      compileCampaignHtml(body(`<a href="${href}">x</a>`), options).problems
    ).toEqual([`Link "${href}" ist keine vollständige Adresse`]);
  });

  describe('UTM parameters', () => {
    const url = (href: string, utmCampaign: string | null = 'ausgabe-1') =>
      compileCampaignHtml(body(`<a href="${href}">x</a>`), {
        ...options,
        utmCampaign,
      }).links[0].url;

    it('keeps existing parameters and the fragment', () => {
      expect(url('https://example.ch/a?b=1&amp;c=2#d')).toBe(
        'https://example.ch/a?b=1&c=2&utm_source=newsletter&utm_medium=email&utm_campaign=ausgabe-1#d'
      );
    });

    it("leaves a link's own UTM parameters alone", () => {
      expect(url('https://example.ch/a?utm_source=x')).toBe(
        'https://example.ch/a?utm_source=x'
      );
    });

    it('leaves other sites alone', () => {
      expect(url('https://www.example.ch/a')).toBe('https://www.example.ch/a');
    });

    it('adds none when switched off', () => {
      expect(url('https://example.ch/a', null)).toBe('https://example.ch/a');
    });
  });

  it('adds the honeypot with tracked clicks and the pixel with tracked opens', () => {
    expect(
      compileCampaignHtml(body('<p>x</p>'), {
        ...options,
        trackClicks: true,
        trackOpens: true,
      }).html
    ).toBe(
      '<!DOCTYPE html><html><head></head><body style="margin:0">*|WEP:HONEYPOT|*<p>x</p>*|WEP:OPEN|*</body></html>'
    );
  });
});

describe('plainTemplate', () => {
  // react-email's <Preview> marks the hidden inbox line and its zero-width
  // filler; a text part that starts with hundreds of invisible characters
  // looks like spam.
  it('leaves out what react-email marks to skip in text: the preheader and its filler', () => {
    const text = plainTemplate(
      body(
        '<div style="display:none" data-skip-in-text="true">Vorschau<div> \u200c\u200b\u200d\u200e\u200f\ufeff \u200c\u200b</div></div><p>Inhalt</p>'
      )
    );

    expect(text).toBe('Inhalt');
  });

  it('keeps merge tags intact and decodes the HTML around them', () => {
    const text = plainTemplate(
      body(
        '<h1>Titel</h1><p>Hallo *|FNAME|*, Müller &amp; Co</p>' +
          '*|IF:ABO=1|*<p>Danke für dein *|ABO_NAME|* mit einer sehr langen Zeile, die nicht umbrechen darf, weil sonst ein Tag zerreissen könnte</p>*|END:IF|*' +
          '<a href="*|WEP:LINK:1|*">Artikel</a> <a href="*|UNSUB|*">Abmelden</a><img src="x.png" alt="Logo">'
      )
    );

    expect(text).toContain('Titel');
    expect(text).toContain('Hallo *|FNAME|*, Müller & Co');
    expect(text).toContain('*|IF:ABO=1|*');
    expect(text).toContain(
      'Danke für dein *|ABO_NAME|* mit einer sehr langen Zeile, die nicht umbrechen darf, weil sonst ein Tag zerreissen könnte'
    );
    expect(text).toContain('Artikel [*|WEP:LINK:1|*]');
    expect(text).toContain('Abmelden [*|UNSUB|*]');
    expect(text).not.toContain('x.png');
    expect(() => compileMerge(text, 'plain')).not.toThrow();
  });

  it('gives a text part the interpreter fills without entities', () => {
    const text = plainTemplate(body('<p>Hallo *|FNAME|*</p>'));

    expect(
      renderMerge(compileMerge(text, 'plain'), {
        fields: { FNAME: 'Müller & <Co>' },
        system: {},
      })
    ).toBe('Hallo Müller & <Co>');
  });
});
