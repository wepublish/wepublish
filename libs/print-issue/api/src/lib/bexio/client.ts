import { fetchUpstream, retry as retryFn, UpstreamError } from '../http';
import type { BexioContact } from './map';
import type { BexioInvoice } from './select';

export type BexioClient = {
  /** invoices dated in [from, to] (YYYY-MM-DD) and which api path answered */
  invoicesInWindow(
    from: string,
    to: string
  ): Promise<{ invoices: BexioInvoice[]; path: 'search' | 'list' }>;
  /** the plain text and the quantity column of one invoice's positions */
  positions(invoiceId: number): Promise<BexioPosition[]>;
  /** every contact link («Kontaktverknüpfung»), indexed by both of its contacts */
  contactLinks(): Promise<Map<number, BexioLink[]>>;
  contacts(): Promise<Map<number, BexioContact>>;
  countries(): Promise<Map<number, string>>;
  salutations(): Promise<Map<number, string>>;
  /** the contact groups («Kontaktgruppen») by id; empty without the right to read them */
  contactGroups(): Promise<Map<number, string>>;
};

export type BexioPosition = {
  text: string;
  /** the quantity column; null for a text position or an unreadable value */
  quantity: number | null;
};

export type BexioLink = { contactId: number; description: string };

type ClientOptions = {
  apiUrl: string;
  token: string;
  fetchFn?: typeof fetch;
  retry?: Parameters<typeof retryFn>[1];
};

/** bexio's largest page */
const PAGE = 2000;

const ENTITIES: Record<string, string> = {
  nbsp: ' ',
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
};

/** a numeric entity's character; the entity itself when it names none */
const fromCode = (entity: string, code: number) =>
  Number.isInteger(code) && code > 0 && code <= 0x10ffff ?
    String.fromCodePoint(code)
  : entity;

const decodeEntities = (text: string) =>
  text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (entity, code: string) =>
    code[0] !== '#' ? (ENTITIES[code.toLowerCase()] ?? entity)
    : code[1] === 'x' || code[1] === 'X' ?
      fromCode(entity, parseInt(code.slice(2), 16))
    : fromCode(entity, Number(code.slice(1)))
  );

/**
 * The plain text of a position's HTML, for the parser and the summary:
 * entities decoded first (so an encoded tag is stripped too), tags removed
 * until none is left and treated as word breaks, any stray `<`/`>` dropped,
 * whitespace collapsed.
 */
const plainText = (html: string) => {
  let text = decodeEntities(html);
  let previous: string;

  do {
    previous = text;
    text = text.replace(/<[^<>]*>/g, ' ');
  } while (text !== previous);

  return text.replace(/[<>]/g, '').replace(/\s+/g, ' ').trim();
};

export function createBexioClient({
  apiUrl,
  token,
  fetchFn = fetch,
  retry,
}: ClientOptions): BexioClient {
  // 429 and 5xx are retried like the importer does; any other refusal is
  // handed back as a null body so the caller decides what it means
  const request = <T>(path: string, init: RequestInit = {}) =>
    retryFn(async (): Promise<{ status: number; body: T | null }> => {
      const res = await fetchUpstream('bexio', fetchFn, `${apiUrl}${path}`, {
        ...init,
        headers: {
          authorization: `Bearer ${token}`,
          accept: 'application/json',
          ...(init.body ? { 'content-type': 'application/json' } : {}),
        },
      });

      if (res.status === 429 || res.status >= 500) {
        throw new UpstreamError(
          'bexio',
          res.status,
          `bexio answered ${res.status}`
        );
      }

      return {
        status: res.status,
        body: res.ok ? ((await res.json()) as T) : null,
      };
    }, retry);

  const expectBody = async <T>(
    path: string,
    init?: RequestInit
  ): Promise<T> => {
    const { status, body } = await request<T>(path, init);

    if (body === null) {
      throw new UpstreamError(
        'bexio',
        status,
        `bexio answered ${status} for ${path}`
      );
    }

    return body;
  };

  const paged = async <T>(
    load: (offset: number) => Promise<T[]>,
    first?: T[]
  ): Promise<T[]> => {
    const all: T[] = [];
    let offset = 0;
    let page = first ?? (await load(0));

    for (;;) {
      all.push(...page);

      if (page.length < PAGE) {
        return all;
      }

      offset += PAGE;
      page = await load(offset);
    }
  };

  const lookup = async (path: string): Promise<Map<number, string>> => {
    const { body } = await request<{ id: number; name: string }[]>(path);

    return new Map((body ?? []).map(entry => [entry.id, entry.name]));
  };

  return {
    async invoicesInWindow(from, to) {
      const criteria = JSON.stringify([
        { field: 'is_valid_from', value: from, criteria: '>=' },
        { field: 'is_valid_from', value: to, criteria: '<=' },
      ]);
      const search = (offset: number) =>
        request<BexioInvoice[]>(
          `/2.0/kb_invoice/search?limit=${PAGE}&offset=${offset}`,
          { method: 'POST', body: criteria }
        );
      const first = await search(0);

      if (first.body !== null) {
        const invoices = await paged(
          offset =>
            search(offset).then(({ status, body }) => {
              if (body === null) {
                throw new UpstreamError(
                  'bexio',
                  status,
                  `bexio answered ${status} for search`
                );
              }

              return body;
            }),
          first.body
        );

        return { invoices, path: 'search' };
      }

      // the search field is not accepted: read everything and filter here
      const all = await paged(offset =>
        expectBody<BexioInvoice[]>(
          `/2.0/kb_invoice?limit=${PAGE}&offset=${offset}`
        )
      );

      return {
        invoices: all.filter(
          invoice =>
            invoice.is_valid_from >= from && invoice.is_valid_from <= to
        ),
        path: 'list',
      };
    },

    async positions(invoiceId) {
      const invoice = await expectBody<{
        positions?: { text?: string | null; amount?: string | null }[];
      }>(`/2.0/kb_invoice/${invoiceId}`);

      return (invoice.positions ?? [])
        .map(position => {
          const quantity = Number(position.amount);

          return {
            text: plainText(position.text ?? ''),
            quantity:
              position.amount != null && Number.isFinite(quantity) ?
                quantity
              : null,
          };
        })
        .filter(position => position.text);
    },

    async contactLinks() {
      const links = await paged(offset =>
        expectBody<
          {
            contact_id: number;
            contact_sub_id: number;
            description?: string | null;
          }[]
        >(`/2.0/contact_relation?limit=${PAGE}&offset=${offset}`)
      );
      const byContact = new Map<number, BexioLink[]>();
      const add = (contact: number, link: BexioLink) =>
        byContact.set(contact, [...(byContact.get(contact) ?? []), link]);

      // a link has no direction that matters here: payer and recipient may be either side
      for (const link of links) {
        const description = plainText(link.description ?? '');

        add(link.contact_id, { contactId: link.contact_sub_id, description });
        add(link.contact_sub_id, { contactId: link.contact_id, description });
      }

      return byContact;
    },

    async contacts() {
      const all = await paged(offset =>
        expectBody<BexioContact[]>(
          `/2.0/contact?limit=${PAGE}&offset=${offset}`
        )
      );

      return new Map(all.map(contact => [contact.id, contact]));
    },

    countries: () => lookup('/2.0/country'),
    salutations: () => lookup('/2.0/salutation'),
    contactGroups: () => lookup('/2.0/contact_group'),
  };
}
