import { compileMerge, renderMerge } from './merge-engine';
import {
  mergeFieldValues,
  SMTP_SYSTEM_TAGS,
  smtpSystemScope,
  SmtpSystemInput,
} from './merge-system';
import { mergeTagName, SYSTEM_MERGE_TAGS } from './merge-tags';

const input = (overrides: Partial<SmtpSystemInput> = {}): SmtpSystemInput => ({
  unsubscribeUrl: 'https://example.ch/newsletter/unsubscribe/tok',
  archiveUrl: 'https://example.ch/newsletter/issue/arch',
  profileUrl: 'https://example.ch/profile#newsletter',
  websiteUrl: 'https://example.ch',
  email: 'jane@example.ch',
  now: new Date('2026-12-31T23:30:00Z'),
  web: false,
  sender: {
    organisationName: 'Verlag <AG>',
    postalAddress: 'Verlag AG\r\n Gasse 1 \n\n3000 Bern',
    phone: '+41 31 000 00 00',
    replyToAddress: null,
    fromAddress: 'news@example.ch',
  },
  list: { name: 'Morgenpost', description: 'Weil du dich angemeldet hast.' },
  ...overrides,
});

describe('SMTP_SYSTEM_TAGS', () => {
  it('decides every tag Mailchimp offers', () => {
    const undecided = SYSTEM_MERGE_TAGS.map(({ tag }) =>
      mergeTagName(tag)
    ).filter(name => !(name in SMTP_SYSTEM_TAGS));

    expect(undecided).toEqual([]);
  });

  it('refuses the tags without an equivalent', () => {
    expect(
      Object.entries(SMTP_SYSTEM_TAGS)
        .filter(([, rule]) => rule === 'refused')
        .map(([name]) => name)
        .sort()
    ).toEqual(
      [
        'ABOUT_LIST',
        'FORWARD',
        'LIST:ADDRESS_VCARD',
        'LIST:ADDRESS_VCARD_HREF',
        'LIST:SUBSCRIBE',
        'LIST:UID',
        'REWARDS',
      ].sort()
    );
  });
});

describe('smtpSystemScope', () => {
  it('fills the system tags of a mail', () => {
    expect(smtpSystemScope(input())).toEqual({
      system: {
        UNSUB: 'https://example.ch/newsletter/unsubscribe/tok',
        ARCHIVE: 'https://example.ch/newsletter/issue/arch',
        UPDATE_PROFILE: 'https://example.ch/profile#newsletter',
        'LIST:ADDRESS': 'Verlag AG\nGasse 1\n3000 Bern',
        'LIST:ADDRESSLINE': 'Verlag AG, Gasse 1, 3000 Bern',
        'LIST:COMPANY': 'Verlag <AG>',
        'LIST:PHONE': '+41 31 000 00 00',
        'LIST:NAME': 'Morgenpost',
        'LIST:DESCRIPTION': 'Weil du dich angemeldet hast.',
        'LIST:URL': 'https://example.ch',
        ABUSE_EMAIL: 'news@example.ch',
        EMAIL: 'jane@example.ch',
        CURRENT_YEAR: '2027',
        ARCHIVE_PAGE: '',
      },
      html: {
        LIST_ADDRESS_HTML: {
          html: 'Verlag AG<br>Gasse 1<br>3000 Bern',
          text: 'Verlag AG\nGasse 1\n3000 Bern',
        },
      },
    });
  });

  it('escapes the address it writes as HTML', () => {
    expect(
      smtpSystemScope(
        input({
          sender: { ...input().sender, postalAddress: 'A & <B>\nBern' },
        })
      ).html.LIST_ADDRESS_HTML.html
    ).toBe('A &amp; &lt;B&gt;<br>Bern');
  });

  it('names the reply-to address for abuse reports when there is one', () => {
    expect(
      smtpSystemScope(
        input({
          sender: { ...input().sender, replyToAddress: 'leser@example.ch' },
        })
      ).system.ABUSE_EMAIL
    ).toBe('leser@example.ch');
  });

  it('has no recipient on the web version', () => {
    const { system } = smtpSystemScope(input({ web: true, email: '' }));

    expect(system).toMatchObject({
      UNSUB: '',
      UPDATE_PROFILE: '',
      EMAIL: '',
      ARCHIVE_PAGE: '1',
    });
  });

  it('drops the links of the web version that would act for a reader', () => {
    const template = compileMerge(
      '<a href="*|UNSUB|*">Abmelden</a> <a href="*|ARCHIVE|*">Archiv</a>' +
        '*|IFNOT:ARCHIVE_PAGE|**|LIST:ADDRESSLINE|**|END:IF|*',
      'html'
    );

    expect(
      renderMerge(template, {
        fields: {},
        ...smtpSystemScope(input({ web: true })),
      })
    ).toBe(
      '<a>Abmelden</a> <a href="https://example.ch/newsletter/issue/arch">Archiv</a>'
    );
  });
});

describe('mergeFieldValues', () => {
  const definitions = [
    { tag: 'FNAME', fallback: 'Leserin' },
    { tag: 'ABO', fallback: '' },
  ];

  it('falls back on an empty value', () => {
    expect(
      mergeFieldValues(definitions, { FNAME: '', ABO: 'Jahresabo' })
    ).toEqual({
      FNAME: 'Leserin',
      ABO: 'Jahresabo',
    });
  });

  it('gives the fallbacks without a recipient', () => {
    expect(mergeFieldValues(definitions)).toEqual({
      FNAME: 'Leserin',
      ABO: '',
    });
  });
});
