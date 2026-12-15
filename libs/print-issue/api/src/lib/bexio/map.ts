import { emptyRow, type ExportRow } from '../csv/row';
import { formatDe } from '../rules/dates';
import { restexemplar } from '../rules/entitlement';
import type { BexioOrder } from './select';

export type BexioContact = {
  id: number;
  contact_type_id: number;
  salutation_id: number | null;
  name_1: string;
  name_2: string | null;
  street_name?: string | null;
  house_number?: string | null;
  address_addition?: string | null;
  /** the older combined address field, still filled by the importer */
  address: string | null;
  postcode: string | null;
  city: string | null;
  country_id: number | null;
  mail: string | null;
  remarks: string | null;
  /** the ids of its contact groups, comma separated */
  contact_group_ids?: string | null;
};

/** The ids of the contact groups a contact is in. */
export const contactGroupIds = (contact: BexioContact): number[] =>
  (contact.contact_group_ids ?? '')
    .split(',')
    .map(id => Number(id.trim()))
    .filter(id => Number.isInteger(id) && id > 0);

export type Lookups = {
  countries: Map<number, string>;
  salutations: Map<number, string>;
};

const COMPANY = 1;
const text = (value: string | null | undefined) => value ?? '';

const personName = (contact: BexioContact) =>
  contact.contact_type_id === COMPANY ?
    contact.name_1
  : [contact.name_2, contact.name_1].filter(Boolean).join(' ');

/**
 * The CSV row of one recipient: the address of `contact`, the kind's label
 * (with the issue for single copies), the period — or, for a contact linked to
 * a payer of a contact group, the invoice that keeps it listed or that the
 * link alone does — and, when someone else pays, who that is.
 */
export function contactToRow(
  contact: BexioContact,
  order: BexioOrder,
  lookups: Lookups,
  payer?: BexioContact
): ExportRow {
  const company = contact.contact_type_id === COMPANY;
  const street = text(contact.street_name);
  const { invoice, kind, copies, period, issue, owed } = order;
  const notes = [
    period && `Zeitraum ${formatDe(period.from)}–${formatDe(period.to)}`,
    kind.refersTo === 'group' && 'über Kontaktverknüpfung',
    kind.refersTo === 'groupInvoice' &&
      invoice &&
      `Rechnung ${invoice.document_nr ?? invoice.id}`,
    payer && payer.id !== contact.id && `bezahlt von ${personName(payer)}`,
  ].filter(Boolean);

  return {
    ...emptyRow(),
    quelle: 'bexio',
    adressnummer:
      /NeueWege-Import Adr (\S+)/.exec(text(contact.remarks))?.[1] ?? '',
    anrede:
      company ? 'Firma'
      : contact.salutation_id != null ?
        (lookups.salutations.get(contact.salutation_id) ?? '')
      : '',
    firma: company ? contact.name_1 : '',
    vorname: company ? '' : text(contact.name_2),
    name: company ? '' : contact.name_1,
    zusatz: text(contact.address_addition),
    strasse: street || (text(contact.address).split('\n')[0] ?? ''),
    hausnummer: street ? text(contact.house_number) : '',
    plz: text(contact.postcode),
    ort: text(contact.city),
    land:
      contact.country_id != null ?
        (lookups.countries.get(contact.country_id) ?? '')
      : '',
    anzahl: copies,
    aboTyp: issue ? `${kind.label} ${issue}` : kind.label,
    zahlungsstatus:
      owed ? restexemplar(owed.delivered, owed.entitled, owed.countsAs) : '',
    beginn:
      period ? formatDe(period.from)
      : invoice ? formatDe(invoice.is_valid_from.slice(0, 10))
      : '',
    email: text(contact.mail),
    hinweis: notes.join(' · '),
  };
}
