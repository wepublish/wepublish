import {
  MailChannel,
  MailTemplateContext,
  MailTemplateVariantFragment,
  MailTemplateVariantInput,
} from '@wepublish/editor/api';

import { createEmptyEmailHtml } from './mail-html';

/** What the edit form holds for one channel of a template. */
export type VersionDraft = {
  subject: string;
  html: string;
  /**
   * Letter only: the letter says what the email says. Its own subject and
   * body are not used then, and not saved.
   */
  sameAsMail: boolean;
  letterLayoutId: string | null;
  /**
   * The uploaded documents that go with this version, in their order: the
   * email attaches them, the letter prints them after its pages.
   */
  attachmentIds: string[];
  /**
   * Letter only, and only read while `sameAsMail`: the letter prints its own
   * documents. Without it such a letter prints what the email attaches.
   */
  ownAttachments: boolean;
};

export type VersionDrafts = Partial<Record<MailChannel, VersionDraft>>;

/** The email first: it is what a person gets without a decision of their own. */
export const VERSION_ORDER = [MailChannel.Mail, MailChannel.Letter];

/** The templates a send on this channel can use. */
export const templatesForChannel = <T extends { channels: MailChannel[] }>(
  templates: readonly T[],
  channel: MailChannel
): T[] => templates.filter(template => template.channels.includes(channel));

/**
 * The account mails carry a login link and go out the moment someone asks for
 * them, so the api refuses a letter version for these purposes.
 */
const EMAIL_ONLY_CONTEXTS: MailTemplateContext[] = [
  MailTemplateContext.Account,
  MailTemplateContext.EmailChange,
];

export const allowsLetterVersion = (
  context: MailTemplateContext | null | undefined
): boolean => !context || !EMAIL_ONLY_CONTEXTS.includes(context);

export const draftsFromVariants = (
  variants: readonly MailTemplateVariantFragment[]
): VersionDrafts =>
  Object.fromEntries(
    variants.map(variant => [
      variant.channel,
      {
        subject: variant.subject,
        html: variant.htmlContent || createEmptyEmailHtml(),
        sameAsMail: !!variant.sameAsMail,
        letterLayoutId: variant.letterLayoutId ?? null,
        attachmentIds: [...variant.attachmentIds],
        ownAttachments: !!variant.ownAttachments,
      },
    ])
  );

/**
 * A version added in the form starts as a copy of the one being looked at,
 * documents included, so the author adapts a message instead of building it
 * again. Stationery is not copied: it is the letter's alone.
 */
export const newVersionDraft = (copyFrom?: VersionDraft): VersionDraft => ({
  subject: copyFrom?.subject ?? '',
  html: copyFrom?.html ?? createEmptyEmailHtml(),
  sameAsMail: false,
  letterLayoutId: null,
  attachmentIds: [...(copyFrom?.attachmentIds ?? [])],
  ownAttachments: false,
});

/**
 * A letter that says what the email says: the default, so there is one text
 * to maintain until the letter needs its own.
 */
export const sharedLetterDraft = (): VersionDraft => ({
  ...newVersionDraft(),
  sameAsMail: true,
});

/** A letter that says what the email says and prints what the email attaches. */
export const followsMailAttachments = (
  drafts: VersionDrafts,
  channel: MailChannel
): boolean => {
  const draft = drafts[channel];

  return (
    channel === MailChannel.Letter &&
    !!draft?.sameAsMail &&
    !draft.ownAttachments &&
    !!drafts[MailChannel.Mail]
  );
};

/**
 * The documents a send on this channel carries: the version's own, or the
 * email's for a letter that follows it.
 */
export const attachmentsFor = (
  drafts: VersionDrafts,
  channel: MailChannel
): string[] =>
  (followsMailAttachments(drafts, channel) ?
    drafts[MailChannel.Mail]?.attachmentIds
  : drafts[channel]?.attachmentIds) ?? [];

/** The same documents in the same order. */
export const sameDocuments = (
  left: readonly string[],
  right: readonly string[]
): boolean =>
  left.length === right.length &&
  left.every((documentId, index) => documentId === right[index]);

/**
 * The versions to save, in the shape the api takes them. Without
 * `attachments` the documents are left out, which keeps whatever the
 * versions have: the api refuses them where the medium has none.
 */
export const variantInputs = (
  drafts: VersionDrafts,
  toText: (html: string) => string,
  { attachments = true }: { attachments?: boolean } = {}
): MailTemplateVariantInput[] =>
  VERSION_ORDER.flatMap(channel => {
    const draft = drafts[channel];

    if (!draft) {
      return [];
    }

    if (channel !== MailChannel.Letter) {
      return {
        channel,
        subject: draft.subject,
        htmlContent: draft.html,
        // The text alternative is always regenerated from the HTML on save.
        textContent: toText(draft.html),
        ...(attachments ? { attachmentIds: draft.attachmentIds } : {}),
      };
    }

    const ownAttachments = draft.sameAsMail && draft.ownAttachments;

    return {
      channel,
      // No copy of the email is kept, so the two cannot drift apart.
      subject: draft.sameAsMail ? '' : draft.subject,
      htmlContent: draft.sameAsMail ? '' : draft.html,
      sameAsMail: draft.sameAsMail,
      letterLayoutId: draft.letterLayoutId,
      ...(attachments ?
        {
          // Nor of its documents, while the letter prints the email's.
          attachmentIds:
            draft.sameAsMail && !ownAttachments ? [] : draft.attachmentIds,
          ownAttachments,
        }
      : {}),
    };
  });

/**
 * Saving never removes a version by leaving it out, so the ones taken away in
 * the form have to be deleted one by one.
 */
export const removedChannels = (
  saved: readonly MailChannel[],
  drafts: VersionDrafts
): MailChannel[] => saved.filter(channel => !drafts[channel]);
