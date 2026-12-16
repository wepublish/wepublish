import { User, UserAddress } from '@prisma/client';
import {
  canReceiveLetters,
  countryName,
  LetterAddressError,
  toLetterAddress,
  UserWithAddress,
} from './letter-recipient';

function user(address: Partial<UserAddress> | null): UserWithAddress {
  return {
    id: 'user-1',
    firstName: 'Jane',
    name: 'Doe',
    address:
      address ?
        ({
          createdAt: new Date(),
          modifiedAt: new Date(),
          userId: 'user-1',
          company: null,
          streetAddress: 'Musterstrasse',
          streetAddressNumber: '7',
          streetAddress2: null,
          streetAddress2Number: null,
          zipCode: '8000',
          city: 'Zürich',
          country: 'Schweiz',
          ...address,
        } as UserAddress)
      : null,
  } as unknown as User & { address: UserAddress | null };
}

describe('toLetterAddress', () => {
  it('builds an address from the user and their address', () => {
    expect(toLetterAddress(user({}))).toEqual({
      name: 'Jane Doe',
      street: 'Musterstrasse',
      number: '7',
      zip: '8000',
      city: 'Zürich',
      country: 'CH',
    });
  });

  it('prefers the company over the personal name', () => {
    expect(toLetterAddress(user({ company: 'Verlag AG' })).name).toBe(
      'Verlag AG'
    );
  });

  it('takes the second line for the street when the first is empty', () => {
    const address = toLetterAddress(
      user({
        streetAddress: null,
        streetAddressNumber: null,
        streetAddress2: 'Kramgasse',
        streetAddress2Number: '10',
      })
    );

    expect(address.street).toBe('Kramgasse');
    expect(address.number).toBe('10');
    expect(address.addition).toBeUndefined();
  });

  it('reads a second line that is a P.O. box as one', () => {
    const address = toLetterAddress(
      user({
        streetAddress: null,
        streetAddressNumber: null,
        streetAddress2: 'Postfach',
        streetAddress2Number: '12',
      })
    );

    expect(address.pobox).toBe('Postfach 12');
    expect(address.street).toBeUndefined();
  });

  // Department, c/o, care home, contact person: what tells the postman whose
  // letterbox it is.
  it('keeps the second line as an addition to the name', () => {
    const address = toLetterAddress(
      user({
        company: 'Kantonsbibliothek',
        streetAddress2: 'Fachstelle Periodika',
      })
    );

    expect(address.addition).toBe('Fachstelle Periodika');
    expect(address.street).toBe('Musterstrasse');
    expect(address.number).toBe('7');
  });

  it('keeps the addition of a reader without a company too', () => {
    expect(
      toLetterAddress(user({ streetAddress2: 'c/o Andreas Muster' })).addition
    ).toBe('c/o Andreas Muster');
  });

  it('joins the number of the second line to its addition', () => {
    expect(
      toLetterAddress(
        user({ streetAddress2: 'Haus', streetAddress2Number: '3' })
      ).addition
    ).toBe('Haus 3');
  });

  it.each([
    ['Postfach', undefined, 'Postfach'],
    ['Postfach 558', undefined, 'Postfach 558'],
    [
      'Kommunikation und Kampagnen, Postfach',
      'Kommunikation und Kampagnen',
      'Postfach',
    ],
    ['Redaktion Bern, Postfach 334', 'Redaktion Bern', 'Postfach 334'],
    [
      'Universität, Büro 3.A.10, Postfach',
      'Universität, Büro 3.A.10',
      'Postfach',
    ],
    ['Rédaction, Case postale 12', 'Rédaction', 'Case postale 12'],
    ['casella postale', undefined, 'casella postale'],
  ])(
    'takes the P.O. box out of the second line «%s»',
    (streetAddress2, addition, pobox) => {
      const address = toLetterAddress(user({ streetAddress2 }));

      expect(address.addition).toBe(addition);
      expect(address.pobox).toBe(pobox);
      expect(address.street).toBe('Musterstrasse');
    }
  );

  it('leaves a second line alone that only mentions a P.O. box', () => {
    const address = toLetterAddress(
      user({ streetAddress2: 'Postfachverwaltung Nord' })
    );

    expect(address.addition).toBe('Postfachverwaltung Nord');
    expect(address.pobox).toBeUndefined();
  });

  it('reads a department in front of a P.O. box in the first line', () => {
    const address = toLetterAddress(
      user({
        streetAddress: 'Neue Zeitung, Redaktion, Postfach',
        streetAddressNumber: null,
      })
    );

    expect(address.addition).toBe('Neue Zeitung, Redaktion');
    expect(address.pobox).toBe('Postfach');
    expect(address.street).toBeUndefined();
  });

  it('keeps the number of a P.O. box in the first line', () => {
    const address = toLetterAddress(
      user({ streetAddress: 'Postfach', streetAddressNumber: '567' })
    );

    expect(address.pobox).toBe('Postfach 567');
    expect(address.street).toBeUndefined();
  });

  it('keeps both lines when the first is a P.O. box and the second is not', () => {
    const address = toLetterAddress(
      user({
        streetAddress: 'Postfach',
        streetAddressNumber: '567',
        streetAddress2: 'Sekretariat',
      })
    );

    expect(address.addition).toBe('Sekretariat');
    expect(address.pobox).toBe('Postfach 567');
  });

  // The renderer breaks a long name over two lines, so it is kept whole here.
  it('keeps a name that needs a second line', () => {
    const name = 'Evangelisch-reformierte Landeskirche des Kantons Zürich';

    expect(toLetterAddress(user({ company: name })).name).toBe(name);
  });

  it('cuts what two lines cannot hold', () => {
    const address = toLetterAddress(
      user({
        company: 'A'.repeat(120),
        streetAddress: 'B'.repeat(60),
        streetAddress2: 'D'.repeat(120),
        city: 'C'.repeat(40),
      })
    );

    expect(address.name).toHaveLength(100);
    expect(address.addition).toHaveLength(100);
    expect(address.street).toHaveLength(40);
    expect(address.city).toHaveLength(25);
  });

  it('refuses a user without an address', () => {
    expect(() => toLetterAddress(user(null))).toThrow(LetterAddressError);
  });

  it('refuses an address whose country cannot be mapped', () => {
    expect(() => toLetterAddress(user({ country: 'Absurdistan' }))).toThrow(
      LetterAddressError
    );
  });

  // Readers live where the short list of the address form does not reach.
  it.each([
    ['USA', 'US'],
    ['Belgien', 'BE'],
    ['Niederlande', 'NL'],
    ['Brasilien', 'BR'],
    ['Vereinigte Staaten', 'US'],
    ['Pays-Bas', 'NL'],
    ['Paesi Bassi', 'NL'],
    ['United Kingdom', 'GB'],
    ['  schweden ', 'SE'],
    ['Schweiz', 'CH'],
    ['de', 'DE'],
  ])('knows the country «%s»', (country, code) => {
    expect(toLetterAddress(user({ country })).country).toBe(code);
  });

  it('keeps a postcode longer than the Swiss ones whole', () => {
    expect(
      toLetterAddress(user({ zipCode: '40411-970', country: 'Brasilien' })).zip
    ).toBe('40411-970');
  });

  it('refuses an address without a zip code', () => {
    expect(() => toLetterAddress(user({ zipCode: null }))).toThrow(
      LetterAddressError
    );
  });
});

describe('canReceiveLetters', () => {
  it('answers without throwing', () => {
    expect(canReceiveLetters(user({}))).toBe(true);
    expect(canReceiveLetters(user(null))).toBe(false);
  });

  // Pingen posts a letter with a QR-bill within Switzerland only.
  it('needs a Swiss address for a letter with a payment slip', () => {
    expect(canReceiveLetters(user({}), { withPaymentSlip: true })).toBe(true);
    expect(
      canReceiveLetters(user({ country: 'DE' }), { withPaymentSlip: true })
    ).toBe(false);
    expect(canReceiveLetters(user({ country: 'DE' }))).toBe(true);
  });
});

describe('countryName', () => {
  afterEach(() => vi.restoreAllMocks());

  it('spells out the countries Neue Wege sends to', () => {
    expect(countryName('CH')).toBe('Schweiz');
    expect(countryName('DE')).toBe('Deutschland');
    expect(countryName('AT')).toBe('Österreich');
    expect(countryName('LI')).toBe('Liechtenstein');
  });

  // The api runs as a pkg-built binary whose Node has only reduced ICU data:
  // `Intl.DisplayNames` there knows no region names and echoes the code back,
  // which put «CH» into the address window that Pingen reads.
  it('does not depend on the region names of the running Node', async () => {
    vi.spyOn(Intl, 'DisplayNames').mockImplementation(function () {
      return { of: (code: string) => code } as unknown as Intl.DisplayNames;
    });
    // load the module the way the binary does: with that Intl from the start
    vi.resetModules();
    const fresh = await import('./letter-recipient');

    expect(fresh.countryName('CH')).toBe('Schweiz');
    expect(fresh.countryName('DE')).toBe('Deutschland');
  });

  it('accepts lower case codes', () => {
    expect(countryName('ch')).toBe('Schweiz');
  });

  it('keeps a code it does not know as given rather than dropping it', () => {
    expect(countryName('ZZ')).toBe('ZZ');
  });
});
