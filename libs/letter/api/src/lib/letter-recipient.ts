import { User, UserAddress } from '@prisma/client';
import { normalizeCountry } from '@wepublish/utils/api';
import type { LetterRecipientOptions } from '@wepublish/mail/api';
import {
  countryName,
  letterCountry,
  readAddressLines,
} from '@wepublish/template/api';
import { LetterAddress } from './letter-provider/letter-provider.interface';

export class LetterAddressError extends Error {}

// The address reader is shared with the address placeholders of a template.
export { countryName, letterCountry, normalizeCountry };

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

function truncate(value: string, limit: number): string {
  return value.length > limit ? value.slice(0, limit) : value;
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
