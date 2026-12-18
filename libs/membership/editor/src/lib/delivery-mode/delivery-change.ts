import type { TFunction } from 'i18next';

/** `emailQuality:dead` → `emailQuality_dead`: a colon would be a namespace to i18next. */
export const reasonKey = (reason: string) => reason.replace(':', '_');

/**
 * The reasons the api writes itself. Anything else is a note an admin typed
 * and is shown as written.
 */
const KNOWN_REASONS = new Set([
  'emailQuality:dead',
  'emailQuality:active',
  'placeholderEmail',
  'bulk',
  'kept',
]);

export const describeReason = (t: TFunction, reason: string) =>
  KNOWN_REASONS.has(reason) ?
    t(`deliveryMode.reason.${reasonKey(reason)}`)
  : reason;

export type DeliveryChange = {
  origin?: string | null;
  reason?: string | null;
  changedAt?: string | null;
  changedBy?: { firstName?: string | null; name: string } | null;
  /** The API key that made the change on behalf of that person. */
  changedByApiToken?: { name: string } | null;
};

/**
 * What is known about the last change besides how the person got there:
 * «am Telefon · 3.12.2026 · Jane Doe». Empty when nothing is.
 */
export function describeDeliveryChangeDetails(
  t: TFunction,
  { reason, changedAt, changedBy, changedByApiToken }: DeliveryChange,
  formatDate: (iso: string) => string
): string {
  return [
    reason && describeReason(t, reason),
    changedAt && formatDate(changedAt),
    changedBy &&
      [changedBy.firstName, changedBy.name].filter(Boolean).join(' '),
    changedByApiToken &&
      t('deliveryMode.viaApiKey', { key: changedByApiToken.name }),
  ]
    .filter(Boolean)
    .join(' · ');
}

/**
 * How a person got onto their channel, as one line: «Von Hand · Beibehalten ·
 * 12.10.2026 · Jane Doe · via API-Schlüssel «Import»». Null for someone who never had a decision.
 */
export function describeDeliveryChange(
  t: TFunction,
  change: DeliveryChange,
  formatDate: (iso: string) => string
): string | null {
  if (!change.origin) {
    return null;
  }

  return [
    t(`deliveryMode.origin.${change.origin}`),
    describeDeliveryChangeDetails(t, change, formatDate),
  ]
    .filter(Boolean)
    .join(' · ');
}
