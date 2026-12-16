import { compileMerge, renderMerge } from '@wepublish/newsletter/email';
import { MergeScopeSnapshot, recipientScope, webScope } from './merge-scope';

const snapshot: MergeScopeSnapshot = {
  definitions: [
    { tag: 'FNAME', expression: 'user.firstName', fallback: 'Leserin' },
    { tag: 'ABO', expression: 'active_abo', fallback: '' },
  ],
  sender: {
    fromName: 'Redaktion',
    fromAddress: 'news@example.ch',
    replyToAddress: null,
    organisationName: 'Verlag AG',
    postalAddress: 'Verlag AG\nGasse 1\n3000 Bern',
    phone: null,
  },
  list: {
    id: '0190f5a2-b3c4-7d5e-8f6a-7b8c9d0e1f2a',
    name: 'Morgenpost',
    slug: 'morgenpost',
    description: null,
  },
  lists: [
    {
      id: '0190f5a2-b3c4-7d5e-8f6a-7b8c9d0e1f2a',
      interest: { category: 'Themen', group: 'Morgen' },
    },
    { id: '0190f5a2-b3c4-7d5e-8f6a-7b8c9d0e1fff', interest: null },
  ],
  websiteUrl: 'https://example.ch',
  trackingBaseUrl: 'https://nl.example.ch',
};

const ISSUE = compileMerge(
  [
    '<p>Hallo *|FNAME|* (*|EMAIL|*)</p>',
    '*|IF:ABO=1|*<p>Abo</p>*|END:IF|*',
    '*|INTERESTED:Themen:Morgen|*<p>Morgen</p>*|END:INTERESTED|*',
    '*|INLIST:0190F5A2B3C47D5E8F6A7B8C9D0E1FFF|**|ELSE:|*<p>Nicht in der zweiten</p>*|END:INLIST|*',
    '<a href="*|WEP:LINK:1|*">Artikel</a>',
    '<a href="*|UNSUB|*">Abmelden</a> *|LIST:NAME|* *|LIST:ADDRESSLINE|*',
    '*|IFNOT:ARCHIVE_PAGE|*<p>Mail</p>*|END:IF|*',
    '*|WEP:OPEN|*',
  ].join(''),
  'html'
);

describe('recipientScope', () => {
  it("fills one reader's mail", () => {
    const html = renderMerge(
      ISSUE,
      recipientScope(snapshot, {
        values: { FNAME: 'Jane', ABO: '1' },
        email: 'jane@example.ch',
        listIds: new Set(['0190f5a2-b3c4-7d5e-8f6a-7b8c9d0e1f2a']),
        unsubscribeUrl: 'https://example.ch/newsletter/unsubscribe/u',
        archiveUrl: 'https://example.ch/newsletter/issue/w',
        now: new Date('2026-12-14T10:00:00Z'),
        link: position => `https://nl.example.ch/nl/c/${position}`,
        open: '<img src="https://nl.example.ch/nl/o/t">',
        honeypot: '',
      })
    );

    expect(html).toBe(
      [
        '<p>Hallo Jane (jane@example.ch)</p>',
        '<p>Abo</p>',
        '<p>Morgen</p>',
        '<p>Nicht in der zweiten</p>',
        '<a href="https://nl.example.ch/nl/c/1">Artikel</a>',
        '<a href="https://example.ch/newsletter/unsubscribe/u">Abmelden</a> Morgenpost Verlag AG, Gasse 1, 3000 Bern',
        '<p>Mail</p>',
        '<img src="https://nl.example.ch/nl/o/t">',
      ].join('')
    );
  });

  it('falls back where a value is empty', () => {
    const html = renderMerge(
      compileMerge('<p>Hallo *|FNAME|*</p>', 'html'),
      recipientScope(snapshot, {
        values: { FNAME: '' },
        email: 'jane@example.ch',
        listIds: new Set(),
        unsubscribeUrl: 'https://example.ch/u',
        archiveUrl: 'https://example.ch/a',
        now: new Date(),
        link: () => '',
        open: '',
        honeypot: '',
      })
    );

    expect(html).toBe('<p>Hallo Leserin</p>');
  });
});

describe('webScope', () => {
  it('fills the web version without a reader', () => {
    const html = renderMerge(
      ISSUE,
      webScope(snapshot, {
        archiveUrl: 'https://example.ch/newsletter/issue/w',
        now: new Date('2026-12-14T10:00:00Z'),
        links: new Map([
          [1, 'https://example.ch/artikel?utm_source=newsletter'],
        ]),
      })
    );

    expect(html).toBe(
      [
        '<p>Hallo Leserin ()</p>',
        '<p>Nicht in der zweiten</p>',
        '<a href="https://example.ch/artikel?utm_source=newsletter">Artikel</a>',
        '<a>Abmelden</a> Morgenpost Verlag AG, Gasse 1, 3000 Bern',
      ].join('')
    );
  });
});
