import { normalizeCountry } from '@wepublish/utils/api';
import countries from 'i18n-iso-countries';
import germanCountries from 'i18n-iso-countries/langs/de.json';
import englishCountries from 'i18n-iso-countries/langs/en.json';
import frenchCountries from 'i18n-iso-countries/langs/fr.json';
import italianCountries from 'i18n-iso-countries/langs/it.json';

/**
 * How a user's stored address reads as a postal address. One reader for the
 * address window of a letter and for the address placeholders of a template,
 * so both print the same lines.
 */

/** The stored address fields; all free text, any of them may be empty. */
export interface AddressFields {
  company?: string | null;
  streetAddress?: string | null;
  streetAddressNumber?: string | null;
  streetAddress2?: string | null;
  streetAddress2Number?: string | null;
  zipCode?: string | null;
  city?: string | null;
  country?: string | null;
}

// The names come from a table, not from `Intl`: the api runs as a pkg-built
// binary whose Node carries only reduced ICU data, and its
// `Intl.DisplayNames` echoes the code back («CH» on the envelope).
countries.registerLocale(germanCountries);
countries.registerLocale(frenchCountries);
countries.registerLocale(italianCountries);
countries.registerLocale(englishCountries);

const COUNTRY_NAME_LANGUAGES = ['de', 'fr', 'it', 'en'];

/**
 * The country of a letter. `normalizeCountry` knows the handful of names the
 * address form offers and is shared with the bexio contact; a letter also
 * goes to a country someone typed in or an import brought along («USA»,
 * «Niederlande»), in any of the languages readers write in.
 */
export function letterCountry(
  country: string | null | undefined
): string | null {
  const known = normalizeCountry(country);

  if (known) {
    return known;
  }

  const name = country?.trim();

  if (!name) {
    return null;
  }

  for (const language of COUNTRY_NAME_LANGUAGES) {
    const code = countries.getAlpha2Code(name, language);

    if (code) {
      return code;
    }
  }

  return null;
}

/**
 * Pingen reads the last address line and rejects a letter whose country it
 * cannot recognise, and it does not accept the iso code we hand its api. So the
 * code is spelled out for the sheet; a code the table does not know is kept as
 * given rather than dropped.
 */
export function countryName(country: string): string {
  return countries.getName(country.toUpperCase(), 'de') ?? country;
}

/**
 * A line that is a P.O. box, or ends in one after a comma: «Postfach»,
 * «Postfach 558», «Redaktion Bern, Postfach 334», «Case postale 12».
 */
const POBOX_REGEX =
  /^(?:(.*\S)\s*[,;]\s*)?((?:postfach|case postale|casella postale|bo[iî]te postale|p\.?\s?o\.?\s?box)(?:\s+\d+)?)$/i;

export function splitPobox(line: string): { rest?: string; pobox?: string } {
  const match = POBOX_REGEX.exec(line);

  return match ?
      { rest: match[1] || undefined, pobox: match[2] }
    : { rest: line || undefined };
}

const joined = (...parts: Array<string | null | undefined>) =>
  parts
    .map(part => part?.trim())
    .filter(Boolean)
    .join(' ');

/**
 * What the two address lines of a user are on a letter. The first line is the
 * street; the second says more about who the letter is for and is printed as
 * the addition. A P.O. box in either line goes below the street, where the
 * post looks for it. An empty first line leaves the street to the second.
 */
export function readAddressLines(address: AddressFields): {
  addition?: string;
  street?: string;
  number?: string;
  pobox?: string;
} {
  const first = address.streetAddress?.trim() ?? '';
  const second = joined(address.streetAddress2, address.streetAddress2Number);

  if (!first) {
    const box = splitPobox(second);

    return box.pobox ?
        { addition: box.rest, pobox: box.pobox }
      : {
          street: address.streetAddress2?.trim() || undefined,
          number: address.streetAddress2Number?.trim() || undefined,
        };
  }

  const firstBox = splitPobox(joined(first, address.streetAddressNumber));

  if (firstBox.pobox) {
    return {
      addition: [firstBox.rest, second].filter(Boolean).join(', ') || undefined,
      pobox: firstBox.pobox,
    };
  }

  const secondBox = splitPobox(second);

  return {
    addition: secondBox.rest,
    street: first,
    number: address.streetAddressNumber?.trim() || undefined,
    pobox: secondBox.pobox,
  };
}

/** An address within this country names no country. */
const HOME_COUNTRY = 'CH';

export const ADDRESS_BLOCK_KEY = 'user_address_block';

const lines = (...parts: Array<string | null | undefined>) =>
  parts.filter(Boolean).join('\n');

/**
 * The address placeholders that are put together rather than stored: street
 * and number, the addition and the P.O. box told apart, zip and city, and the
 * whole address as a letter prints it, one line each. All of them exist for a
 * user with an address, empty where it has nothing to say, so a template that
 * shows one is not told the placeholder is unknown.
 */
export function deriveAddressFields(user: {
  firstName?: string | null;
  name?: string | null;
  address?: AddressFields | null;
}): Record<string, string> {
  const address = user?.address;

  if (!address || typeof address !== 'object') {
    return {};
  }

  const { addition, street, number, pobox } = readAddressLines(address);
  const streetLine = joined(street, number);
  const zipCity = joined(address.zipCode, address.city);
  const name =
    address.company?.trim() || joined(user.firstName, user.name) || undefined;

  const country = letterCountry(address.country);
  const countryLine =
    country === HOME_COUNTRY ? ''
    : country ? countryName(country)
    : (address.country?.trim() ?? '');

  return {
    user_address_street: streetLine,
    user_address_addition: addition ?? '',
    user_address_pobox: pobox ?? '',
    user_address_zipCity: zipCity,
    [ADDRESS_BLOCK_KEY]: lines(
      name,
      addition,
      streetLine,
      pobox,
      zipCity,
      countryLine
    ),
  };
}

const withBlock = (
  data: Record<string, any>,
  separator: string
): Record<string, any> =>
  typeof data[ADDRESS_BLOCK_KEY] === 'string' ?
    {
      ...data,
      [ADDRESS_BLOCK_KEY]: data[ADDRESS_BLOCK_KEY].replace(/\n/g, separator),
    }
  : data;

/**
 * The enriched data for an html body: the address block breaks its lines
 * there with `<br>`. A text part and a Word document take the data as it is.
 */
export const withHtmlLineBreaks = (data: Record<string, any>) =>
  withBlock(data, '<br>');

/** The enriched data for a single line (a subject): the block's lines in a row. */
export const withoutLineBreaks = (data: Record<string, any>) =>
  withBlock(data, ', ');
