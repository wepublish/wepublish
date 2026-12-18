import {
  ADDRESS_BLOCK_KEY,
  deriveAddressFields,
  readAddressLines,
  withHtmlLineBreaks,
  withoutLineBreaks,
} from './postal-address';

const address = {
  company: null,
  streetAddress: 'Musterstrasse',
  streetAddressNumber: '1',
  streetAddress2: null,
  streetAddress2Number: null,
  zipCode: '8000',
  city: 'Zürich',
  country: 'Schweiz',
};

const jane = { firstName: 'Jane', name: 'Doe' };

describe('readAddressLines', () => {
  it('takes the first line as the street and the second as the addition', () => {
    expect(
      readAddressLines({ ...address, streetAddress2: 'c/o Redaktion' })
    ).toEqual({
      addition: 'c/o Redaktion',
      street: 'Musterstrasse',
      number: '1',
      pobox: undefined,
    });
  });

  it('finds a P.O. box at the end of the second line', () => {
    expect(
      readAddressLines({
        ...address,
        streetAddress2: 'c/o Redaktion, Postfach',
        streetAddress2Number: '12',
      })
    ).toEqual({
      addition: 'c/o Redaktion',
      street: 'Musterstrasse',
      number: '1',
      pobox: 'Postfach 12',
    });
  });
});

describe('deriveAddressFields', () => {
  it('adds nothing for a user without an address', () => {
    expect(deriveAddressFields({ ...jane, address: null })).toEqual({});
    expect(deriveAddressFields(jane)).toEqual({});
  });

  it('puts street and number, zip and city on a line each', () => {
    expect(deriveAddressFields({ ...jane, address })).toEqual({
      user_address_street: 'Musterstrasse 1',
      user_address_addition: '',
      user_address_pobox: '',
      user_address_zipCity: '8000 Zürich',
      user_address_block: 'Jane Doe\nMusterstrasse 1\n8000 Zürich',
    });
  });

  it('keeps the P.O. box of the second line apart from the addition', () => {
    expect(
      deriveAddressFields({
        ...jane,
        address: { ...address, streetAddress2: 'c/o Redaktion, Postfach 12' },
      })
    ).toMatchObject({
      user_address_street: 'Musterstrasse 1',
      user_address_addition: 'c/o Redaktion',
      user_address_pobox: 'Postfach 12',
      user_address_block:
        'Jane Doe\nc/o Redaktion\nMusterstrasse 1\nPostfach 12\n8000 Zürich',
    });
  });

  it('has no street when the first line is a P.O. box', () => {
    expect(
      deriveAddressFields({
        ...jane,
        address: {
          ...address,
          streetAddress: 'Case postale',
          streetAddressNumber: '7',
        },
      })
    ).toMatchObject({
      user_address_street: '',
      user_address_pobox: 'Case postale 7',
      user_address_block: 'Jane Doe\nCase postale 7\n8000 Zürich',
    });
  });

  it('addresses a company by its name, as a letter does', () => {
    expect(
      deriveAddressFields({
        ...jane,
        address: { ...address, company: 'Muster AG' },
      })['user_address_block']
    ).toBe('Muster AG\nMusterstrasse 1\n8000 Zürich');
  });

  it('names the country only abroad, spelled out', () => {
    const block = (country: string | null) =>
      deriveAddressFields({ ...jane, address: { ...address, country } })[
        'user_address_block'
      ];

    expect(block('CH')).toBe('Jane Doe\nMusterstrasse 1\n8000 Zürich');
    expect(block(null)).toBe('Jane Doe\nMusterstrasse 1\n8000 Zürich');
    expect(block('DE')).toBe(
      'Jane Doe\nMusterstrasse 1\n8000 Zürich\nDeutschland'
    );
    expect(block('Niederlande')).toBe(
      'Jane Doe\nMusterstrasse 1\n8000 Zürich\nNiederlande'
    );
    expect(block('Atlantis')).toBe(
      'Jane Doe\nMusterstrasse 1\n8000 Zürich\nAtlantis'
    );
  });

  it('leaves out what is missing instead of printing empty lines', () => {
    expect(
      deriveAddressFields({
        name: 'Doe',
        address: { city: 'Zürich' },
      })
    ).toMatchObject({
      user_address_zipCity: 'Zürich',
      user_address_block: 'Doe\nZürich',
    });
  });
});

describe('the address block in a body', () => {
  const data = { [ADDRESS_BLOCK_KEY]: 'Jane Doe\n8000 Zürich', other: 'a\nb' };

  it('breaks its lines in html', () => {
    expect(withHtmlLineBreaks(data)).toEqual({
      [ADDRESS_BLOCK_KEY]: 'Jane Doe<br>8000 Zürich',
      other: 'a\nb',
    });
  });

  it('goes on one line where a line break has no place (a subject)', () => {
    expect(withoutLineBreaks(data)).toEqual({
      [ADDRESS_BLOCK_KEY]: 'Jane Doe, 8000 Zürich',
      other: 'a\nb',
    });
  });

  it('leaves data without a block alone', () => {
    expect(withHtmlLineBreaks({ a: 1 })).toEqual({ a: 1 });
  });
});
