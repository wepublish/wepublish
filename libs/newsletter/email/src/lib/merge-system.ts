/**
 * What Mailchimp's system tags become when we send an issue ourselves (§6.2).
 *
 * `SMTP_SYSTEM_TAGS` decides every tag of `SYSTEM_MERGE_TAGS`; its spec fails
 * on a tag added there without a decision here. `smtpSystemScope` fills them
 * for one mail or for the web version, from values the prepare job reads once
 * into the snapshot, so an edit to the sender or the list during a send changes
 * nothing.
 */
import type { MergeScope } from './merge-engine';

/**
 * - `supported`: filled from the sender, the list or the delivery;
 * - `refused`: no equivalent, validation refuses it;
 * - `needsPhone`, `needsDescription`: refused while that value is empty;
 * - `condition`: only ever compared (`ARCHIVE_PAGE`).
 */
export type SmtpSystemRule =
  'supported' | 'refused' | 'needsPhone' | 'needsDescription' | 'condition';

export const SMTP_SYSTEM_TAGS: Record<string, SmtpSystemRule> = {
  UNSUB: 'supported',
  ARCHIVE: 'supported',
  UPDATE_PROFILE: 'supported',
  'HTML:LIST_ADDRESS_HTML': 'supported',
  'LIST:ADDRESS': 'supported',
  'LIST:ADDRESSLINE': 'supported',
  'LIST:COMPANY': 'supported',
  'LIST:PHONE': 'needsPhone',
  ABUSE_EMAIL: 'supported',
  'LIST:NAME': 'supported',
  'LIST:DESCRIPTION': 'needsDescription',
  'LIST:URL': 'supported',
  EMAIL: 'supported',
  CURRENT_YEAR: 'supported',
  ARCHIVE_PAGE: 'condition',
  // No hosted sign-up page until the website block (§6.11, step 5).
  'LIST:SUBSCRIBE': 'refused',
  REWARDS: 'refused',
  FORWARD: 'refused',
  ABOUT_LIST: 'refused',
  'LIST:UID': 'refused',
  'LIST:ADDRESS_VCARD': 'refused',
  'LIST:ADDRESS_VCARD_HREF': 'refused',
};

export interface SmtpSystemInput {
  /** The delivery's unsubscribe page, or the website's test page (P4). */
  unsubscribeUrl: string;
  /** The campaign's web version on the website. */
  archiveUrl: string;
  /** The newsletter section of the website profile. */
  profileUrl: string;
  /** `WEBSITE_URL`. */
  websiteUrl: string;
  email: string;
  /** The send time; `CURRENT_YEAR` is its year in Europe/Zurich. */
  now: Date;
  /** The web version: no recipient, `ARCHIVE_PAGE` true. */
  web: boolean;
  sender: {
    organisationName: string;
    postalAddress: string;
    phone?: string | null;
    replyToAddress?: string | null;
    fromAddress: string;
  };
  list: { name: string; description?: string | null };
}

const escapeHtml = (value: string) =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#x27;');

const addressLines = (address: string) =>
  address
    .split(/\r\n|\r|\n/)
    .map(line => line.trim())
    .filter(Boolean);

const zurichYear = (now: Date) =>
  new Intl.DateTimeFormat('de-CH', {
    timeZone: 'Europe/Zurich',
    year: 'numeric',
  }).format(now);

export function smtpSystemScope(
  input: SmtpSystemInput
): Required<Pick<MergeScope, 'system' | 'html'>> {
  const { sender, list, web } = input;
  const lines = addressLines(sender.postalAddress);

  return {
    system: {
      // On the web version these would act for whoever reads it; an empty
      // value drops the link and keeps its text (`renderMerge`).
      UNSUB: web ? '' : input.unsubscribeUrl,
      ARCHIVE: input.archiveUrl,
      UPDATE_PROFILE: web ? '' : input.profileUrl,
      'LIST:ADDRESS': lines.join('\n'),
      'LIST:ADDRESSLINE': lines.join(', '),
      'LIST:COMPANY': sender.organisationName,
      'LIST:PHONE': sender.phone ?? '',
      'LIST:NAME': list.name,
      'LIST:DESCRIPTION': list.description ?? '',
      'LIST:URL': input.websiteUrl,
      ABUSE_EMAIL: sender.replyToAddress || sender.fromAddress,
      EMAIL: web ? '' : input.email,
      CURRENT_YEAR: zurichYear(input.now),
      ARCHIVE_PAGE: web ? '1' : '',
    },
    html: {
      LIST_ADDRESS_HTML: {
        html: lines.map(escapeHtml).join('<br>'),
        text: lines.join('\n'),
      },
    },
  };
}

/**
 * A field's value, or its fallback when the expression gave nothing (D8).
 * Without values, as on the web version, every field is its fallback.
 */
export function mergeFieldValues(
  definitions: { tag: string; fallback: string }[],
  values: Record<string, string> = {}
): Record<string, string> {
  return Object.fromEntries(
    definitions.map(({ tag, fallback }) => [tag, values[tag] || fallback])
  );
}
