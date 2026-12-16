import { randomUUID } from 'node:crypto';
import MailComposer from 'nodemailer/lib/mail-composer';
import { renderMerge } from '@wepublish/newsletter/email';
import {
  HONEYPOT_POSITION,
  NewsletterTokens,
} from '../tokens/newsletter-token';
import {
  MergeScopeSnapshot,
  newsletterPages,
  recipientScope,
} from './merge-scope';
import { CompiledTemplates } from './newsletter-snapshot.service';

export interface NewsletterMailInput {
  scope: MergeScopeSnapshot;
  templates: CompiledTemplates;
  /** Stored link URLs by position. */
  links: Map<number, string>;
  campaignId: string;
  /** null for a test mail (P4): no row, no tracking, the test unsubscribe. */
  delivery: { id: string } | null;
  email: string;
  /** The reader's merge-field values, before the fallbacks. */
  values: Record<string, string>;
  /** The lists the reader is a confirmed, current subscriber of. */
  listIds: Set<string>;
  tokens: NewsletterTokens;
  /** The medium, for `Feedback-ID`. */
  medium: string;
  trackOpens: boolean;
  trackClicks: boolean;
  now: Date;
  onDroppedLink?: (source: string, value: string) => void;
}

export interface NewsletterMail {
  envelope: { from: string; to: string };
  raw: Buffer;
  messageId: string;
  subject: string;
  html: string;
  text: string;
}

const domainOf = (address: string) =>
  address.slice(address.lastIndexOf('@') + 1).toLowerCase();

/** A header's display name or list name, kept on one line. */
const oneLine = (value: string) => value.replace(/[\r\n]+/g, ' ').trim();

/**
 * The mail of one reader, or a test mail (§6.4 headers, P4). The merge
 * values are filled per context by the interpreter; the subject is free of
 * control characters by then, and nodemailer encodes the headers.
 */
export async function buildNewsletterMail(
  input: NewsletterMailInput
): Promise<NewsletterMail> {
  const { scope, tokens, delivery } = input;
  const base = scope.trackingBaseUrl;
  const domain = domainOf(scope.sender.fromAddress);
  const pages = newsletterPages(scope.websiteUrl);
  const tracked = (kind: 'open' | 'click', link = 0) =>
    delivery ?
      `${base}/nl/${kind === 'open' ? 'o' : 'c'}/${tokens.sign({ kind, id: delivery.id, link })}`
    : '';
  const trackClicks = !!delivery && input.trackClicks;
  const trackOpens = !!delivery && input.trackOpens;

  const mergeScope = recipientScope(scope, {
    values: input.values,
    email: input.email,
    listIds: input.listIds,
    unsubscribeUrl:
      delivery ?
        pages.unsubscribe(tokens.sign({ kind: 'unsubscribe', id: delivery.id }))
      : pages.testUnsubscribe,
    archiveUrl: pages.issue(tokens.sign({ kind: 'web', id: input.campaignId })),
    now: input.now,
    link: position =>
      trackClicks ?
        tracked('click', position)
      : (input.links.get(position) ?? ''),
    open:
      trackOpens ?
        `<img src="${tracked('open')}" width="1" height="1" alt="" style="display:block;width:1px;height:1px;border:0" />`
      : '',
    honeypot:
      trackClicks ?
        `<a href="${tracked('click', HONEYPOT_POSITION)}" style="display:none" aria-hidden="true" tabindex="-1"></a>`
      : '',
  });
  mergeScope.onDroppedLink = input.onDroppedLink;

  const filled = renderMerge(input.templates.subject, mergeScope);
  const subject = delivery ? filled : `[Test] ${filled}`;
  const html = renderMerge(input.templates.html, mergeScope);
  const text = renderMerge(input.templates.text, mergeScope);
  const messageId = `<${delivery ? delivery.id : `test-${randomUUID()}`}@${domain}>`;

  const headers: Record<string, string> = {
    'List-Unsubscribe':
      delivery ?
        `<${base}/nl/u/${tokens.sign({ kind: 'unsubscribe', id: delivery.id })}>`
      : `<${base}/nl/test-unsubscribe>`,
    'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    'List-Id': `${oneLine(scope.list.name)} <${scope.list.slug}.${domain}>`,
  };

  if (delivery) {
    headers['Feedback-ID'] =
      `${input.campaignId}:${scope.list.slug}:${input.medium}:wepublish`;
    headers['X-Mailin-custom'] = delivery.id;
  }

  const raw = await new MailComposer({
    from: {
      name: oneLine(scope.sender.fromName),
      address: scope.sender.fromAddress,
    },
    replyTo: scope.sender.replyToAddress ?? undefined,
    to: input.email,
    subject,
    html,
    text,
    messageId,
    date: input.now,
    headers,
  })
    .compile()
    .build();

  return {
    envelope: { from: scope.sender.fromAddress, to: input.email },
    raw,
    messageId,
    subject,
    html,
    text,
  };
}
