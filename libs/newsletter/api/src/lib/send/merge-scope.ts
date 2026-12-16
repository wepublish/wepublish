/**
 * What a mail and the web version are filled with, built from the campaign's
 * snapshot (`mergeScope`, P7). The definitions and the sender's and list's
 * values are read once by the prepare job, so an edit during a send changes
 * neither the remaining mails nor the web version (§6.2).
 */
import {
  listMergeId,
  MergeScope,
  mergeFieldValues,
  smtpSystemScope,
} from '@wepublish/newsletter/email';

export interface MergeScopeSnapshot {
  definitions: { tag: string; expression: string; fallback: string }[];
  sender: {
    fromName: string;
    fromAddress: string;
    replyToAddress: string | null;
    organisationName: string;
    postalAddress: string;
    phone: string | null;
  };
  /** The campaign's list. */
  list: { id: string; name: string; slug: string; description: string | null };
  /** Every list, with the Mailchimp group an INTERESTED condition names. */
  lists: { id: string; interest: { category: string; group: string } | null }[];
  /** `WEBSITE_URL`, as the issue went out. */
  websiteUrl: string;
  /** The origin of the tracking and unsubscribe endpoints. */
  trackingBaseUrl: string;
}

/** The website pages the public links of an issue point at (P5). */
export const newsletterPages = (websiteUrl: string) => {
  const base = websiteUrl.replace(/\/+$/, '');

  return {
    unsubscribe: (token: string) => `${base}/newsletter/unsubscribe/${token}`,
    testUnsubscribe: `${base}/newsletter/unsubscribe/test`,
    issue: (token: string) => `${base}/newsletter/issue/${token}`,
    profile: `${base}/profile`,
  };
};

export interface RecipientScopeInput {
  /** The reader's merge-field values, before the fallbacks. */
  values: Record<string, string>;
  email: string;
  /** The lists the reader is a confirmed, current subscriber of. */
  listIds: Set<string>;
  unsubscribeUrl: string;
  archiveUrl: string;
  now: Date;
  link: (position: number) => string;
  /** The pixel and the honeypot as HTML; empty when not tracked. */
  open: string;
  honeypot: string;
}

const listConditions = (
  snapshot: MergeScopeSnapshot,
  isMember: (listId: string) => boolean
): Pick<MergeScope, 'isInList' | 'isInterested'> => {
  const byMergeId = new Map(
    snapshot.lists.map(list => [listMergeId(list.id), list.id])
  );

  return {
    isInList: mergeId => {
      const id = byMergeId.get(mergeId);
      return id ? isMember(id) : false;
    },
    // In SMTP mode a Mailchimp group stands for the list that carries its
    // names (§6.2); validation refuses a pair no list carries.
    isInterested: (category, group) => {
      const list = snapshot.lists.find(
        ({ interest }) =>
          interest?.category === category && interest.group === group
      );
      return list ? isMember(list.id) : false;
    },
  };
};

const systemInput = (snapshot: MergeScopeSnapshot) => ({
  profileUrl: newsletterPages(snapshot.websiteUrl).profile,
  websiteUrl: snapshot.websiteUrl,
  sender: snapshot.sender,
  list: snapshot.list,
});

export function recipientScope(
  snapshot: MergeScopeSnapshot,
  input: RecipientScopeInput
): MergeScope {
  return {
    fields: mergeFieldValues(snapshot.definitions, input.values),
    ...smtpSystemScope({
      ...systemInput(snapshot),
      unsubscribeUrl: input.unsubscribeUrl,
      archiveUrl: input.archiveUrl,
      email: input.email,
      now: input.now,
      web: false,
    }),
    ...listConditions(snapshot, id => input.listIds.has(id)),
    wep: { link: input.link, open: input.open, honeypot: input.honeypot },
  };
}

/**
 * The web version has no reader (§6.2): fields are their fallbacks, every
 * group and list condition reads «not a member», links are the stored URLs,
 * and there is neither a pixel nor a honeypot.
 */
export function webScope(
  snapshot: MergeScopeSnapshot,
  input: { archiveUrl: string; now: Date; links: Map<number, string> }
): MergeScope {
  return {
    fields: mergeFieldValues(snapshot.definitions),
    ...smtpSystemScope({
      ...systemInput(snapshot),
      unsubscribeUrl: '',
      archiveUrl: input.archiveUrl,
      email: '',
      now: input.now,
      web: true,
    }),
    ...listConditions(snapshot, () => false),
    wep: {
      link: position => input.links.get(position) ?? '',
      open: '',
      honeypot: '',
    },
  };
}
