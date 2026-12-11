import { User, UserAddress } from '@prisma/client';
import { normalizeCountry } from '@wepublish/utils/api';
import type { LetterRecipientOptions } from '@wepublish/mail/api';
import countries from 'i18n-iso-countries';
import germanCountries from 'i18n-iso-countries/langs/de.json';
import englishCountries from 'i18n-iso-countries/langs/en.json';
import frenchCountries from 'i18n-iso-countries/langs/fr.json';
import italianCountries from 'i18n-iso-countries/langs/it.json';
import { LetterAddress } from './letter-provider/letter-provider.interface';

export class LetterAddressError extends Error {}

export { normalizeCountry };

/**
 * Pingen prints Swiss QR-bills on perforated paper but only posts letters
 * carrying one within Switzerland.
 */
export const PAYMENT_SLIP_COUNTRY = 'CH';

/**
 * The name and the addition may take two lines of the address window each
 * (the renderer breaks them by their printed width); the rest prints on one
 * line.
 */
const FIELD_LIMITS = {
  name: 100,
  addition: 100,
  street: 40,
  pobox: 45,
  number: 10,
  // «40411-970» (Brazil), «12345-6789» (USA)
  zip: 10,
  city: 25,
};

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

function truncate(value: string, limit: number): string {
  return value.length > limit ? value.slice(0, limit) : value;
}

/**
 * A line that is a P.O. box, or ends in one after a comma: «Postfach»,
 * «Postfach 558», «Redaktion Bern, Postfach 334», «Case postale 12».
 */
const POBOX_REGEX =
  /^(?:(.*\S)\s*[,;]\s*)?((?:postfach|case postale|casella postale|bo[iî]te postale|p\.?\s?o\.?\s?box)(?:\s+\d+)?)$/i;

function splitPobox(line: string): { rest?: string; pobox?: string } {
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
function readAddressLines(address: UserAddress): {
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

export type UserWithAddress = User & { address: UserAddress | null };

export function toLetterAddress(user: UserWithAddress): LetterAddress {
  const address = user.address;

  if (!address) {
    throw new LetterAddressError(`User ${user.id} has no address`);
  }

  const name =
    address.company?.trim() ||
    [user.firstName, user.name].filter(Boolean).join(' ').trim();

  if (!name) {
    throw new LetterAddressError(`User ${user.id} has no name to address`);
  }

  const { addition, street, number, pobox } = readAddressLines(address);

  if (!street && !pobox) {
    throw new LetterAddressError(`User ${user.id} has no street address`);
  }

  if (!address.zipCode?.trim() || !address.city?.trim()) {
    throw new LetterAddressError(`User ${user.id} has no zip code or city`);
  }

  const country = letterCountry(address.country);

  if (!country) {
    throw new LetterAddressError(
      `User ${user.id} has no usable country (${address.country ?? 'empty'})`
    );
  }

  return {
    name: truncate(name, FIELD_LIMITS.name),
    ...(addition ?
      { addition: truncate(addition, FIELD_LIMITS.addition) }
    : {}),
    ...(street ? { street: truncate(street, FIELD_LIMITS.street) } : {}),
    ...(pobox ? { pobox: truncate(pobox, FIELD_LIMITS.pobox) } : {}),
    number: number ? truncate(number, FIELD_LIMITS.number) : undefined,
    zip: truncate(address.zipCode.trim(), FIELD_LIMITS.zip),
    city: truncate(address.city.trim(), FIELD_LIMITS.city),
    country,
  };
}

export function canReceiveLetters(
  user: UserWithAddress,
  { withPaymentSlip = false }: LetterRecipientOptions = {}
): boolean {
  try {
    const address = toLetterAddress(user);

    return !withPaymentSlip || address.country === PAYMENT_SLIP_COUNTRY;
  } catch {
    return false;
  }
}
