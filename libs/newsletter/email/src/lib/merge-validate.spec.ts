import { compileMerge } from './merge-engine';
import { MergeValidationInput, validateMerge } from './merge-validate';

const LIST_ID = '0190f5a2-b3c4-4d5e-8f6a-7b8c9d0e1f2a';
const LIST_TAG = '0190F5A2B3C44D5E8F6A7B8C9D0E1F2A';
const FOOTER = '<a href="*|UNSUB|*">Abmelden</a> *|LIST:ADDRESSLINE|*';

const smtp = (
  html: string,
  overrides: Partial<MergeValidationInput> = {}
): string[] =>
  validateMerge({
    html: compileMerge(html, 'html'),
    fields: ['FNAME', 'ABO'],
    lists: [
      {
        id: LIST_ID,
        interest: { category: 'Kundschaft', group: 'Stammkundschaft' },
      },
    ],
    sender: { phone: true },
    list: { description: true },
    ...overrides,
  });

describe('validateMerge', () => {
  it('accepts what the renderer writes', () => {
    expect(
      smtp(
        [
          '<p>Hallo *|FNAME|*</p>',
          '*|IF:ABO=Jahresabo|*<p>x</p>*|END:IF|*',
          '*|INTERESTED:Kundschaft:Stammkundschaft|**|ELSE:|*<p>y</p>*|END:INTERESTED|*',
          `*|INLIST:${LIST_TAG}|*<p>z</p>*|END:INLIST|*`,
          '*|IFNOT:ARCHIVE_PAGE|**|HTML:LIST_ADDRESS_HTML|**|END:IF|*',
          '<a href="*|ARCHIVE|*">Im Browser</a> *|LIST:PHONE|* *|CURRENT_YEAR|*',
          FOOTER,
        ].join(''),
        { subject: compileMerge('Für *|FNAME|*', 'subject') }
      )
    ).toEqual([]);
  });

  it('names unknown tags once', () => {
    expect(
      smtp(`*|MMERGE9|* *|MMERGE9|* *|IF:GENDER=f|*x*|END:IF|*${FOOTER}`)
    ).toEqual([
      'Unbekannter Merge-Tag «*|MMERGE9|*»',
      'Unbekannter Merge-Tag «*|IF:GENDER=f|*»',
    ]);
  });

  it('refuses system tags without an SMTP equivalent', () => {
    expect(smtp(`<a href="*|FORWARD|*">x</a> *|REWARDS|*${FOOTER}`)).toEqual([
      '«*|FORWARD|*» gibt es beim Versand über SMTP nicht',
      '«*|REWARDS|*» gibt es beim Versand über SMTP nicht',
    ]);
  });

  it('refuses tags whose value is missing', () => {
    expect(
      smtp(`*|LIST:PHONE|* *|LIST:DESCRIPTION|*${FOOTER}`, {
        sender: { phone: false },
        list: { description: false },
      })
    ).toEqual([
      '«*|LIST:PHONE|*» ist leer: beim Absender ist keine Telefonnummer hinterlegt',
      '«*|LIST:DESCRIPTION|*» ist leer: die Liste hat keine Beschreibung',
    ]);
  });

  it('refuses HTML tags outside the text of the mail', () => {
    expect(
      smtp(`<img alt="*|HTML:LIST_ADDRESS_HTML|*">${FOOTER}`, {
        subject: compileMerge('*|HTML:LIST_ADDRESS_HTML|*', 'subject'),
      })
    ).toEqual([
      '«*|HTML:LIST_ADDRESS_HTML|*» ist in einem HTML-Attribut nicht erlaubt',
      '«*|HTML:LIST_ADDRESS_HTML|*» ist im Betreff nicht erlaubt',
    ]);
  });

  it('refuses unknown HTML tags', () => {
    expect(smtp(`*|HTML:FNAME|*${FOOTER}`)).toEqual([
      'Unbekannter Merge-Tag «*|HTML:FNAME|*»',
    ]);
  });

  it('refuses groups and lists no list stands for', () => {
    expect(
      smtp(
        '*|INTERESTED:Kundschaft:Neu|*x*|END:INTERESTED|*' +
          '*|INLIST:FFFFF5A2B3C44D5E8F6A7B8C9D0E1F2A|*x*|END:INLIST|*' +
          FOOTER
      )
    ).toEqual([
      'Keine Liste gehört zur Mailchimp-Gruppe «Kundschaft: Neu»',
      'Die Liste in «*|INLIST:FFFFF5A2B3C44D5E8F6A7B8C9D0E1F2A|*» gibt es nicht',
    ]);
  });

  it('refuses internal tags in an issue', () => {
    expect(smtp(`<a href="*|WEP:LINK:1|*">x</a>*|WEP:OPEN|*${FOOTER}`)).toEqual(
      [
        '«*|WEP:LINK:1|*» ist ein interner Merge-Tag',
        '«*|WEP:OPEN|*» ist ein interner Merge-Tag',
      ]
    );
  });

  it('accepts internal tags in a compiled snapshot', () => {
    expect(
      smtp(`<a href="*|WEP:LINK:1|*">x</a>*|WEP:OPEN|*${FOOTER}`, {
        internal: true,
      })
    ).toEqual([]);
  });

  it('allows ARCHIVE_PAGE only as a condition', () => {
    expect(smtp(`*|ARCHIVE_PAGE|*${FOOTER}`)).toEqual([
      '«*|ARCHIVE_PAGE|*» ist nur als Bedingung erlaubt',
    ]);
  });

  it('wants an unsubscribe link', () => {
    expect(smtp('*|LIST:ADDRESSLINE|*')).toEqual([
      'Es fehlt ein Abmeldelink (*|UNSUB|*)',
    ]);
  });

  it('checks the text part too', () => {
    expect(
      smtp(FOOTER, { text: compileMerge('Hallo *|NICKNAME|*', 'plain') })
    ).toEqual(['Unbekannter Merge-Tag «*|NICKNAME|*»']);
  });
});
