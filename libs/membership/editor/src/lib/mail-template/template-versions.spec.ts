import { MailChannel, MailTemplateContext } from '@wepublish/editor/api';

import {
  allowsLetterVersion,
  attachmentsFor,
  draftsFromVariants,
  newVersionDraft,
  removedChannels,
  sharedLetterDraft,
  templatesForChannel,
  variantInputs,
} from './template-versions';

const variant = (channel: MailChannel, over = {}) => ({
  id: `v-${channel}`,
  channel,
  subject: `Subject ${channel}`,
  htmlContent: `<p>${channel}</p>`,
  textContent: null,
  sameAsMail: false,
  letterLayoutId: null,
  attachmentIds: [] as string[],
  ownAttachments: false,
  ...over,
});

describe('templatesForChannel', () => {
  const templates = [
    { id: 'both', channels: [MailChannel.Mail, MailChannel.Letter] },
    { id: 'mail', channels: [MailChannel.Mail] },
    { id: 'letter', channels: [MailChannel.Letter] },
  ];

  it('offers only the templates written for the channel', () => {
    expect(
      templatesForChannel(templates, MailChannel.Mail).map(({ id }) => id)
    ).toEqual(['both', 'mail']);
    expect(
      templatesForChannel(templates, MailChannel.Letter).map(({ id }) => id)
    ).toEqual(['both', 'letter']);
  });
});

describe('allowsLetterVersion', () => {
  it('refuses a letter for the account mails, which carry a login link', () => {
    expect(allowsLetterVersion(MailTemplateContext.Account)).toBe(false);
    expect(allowsLetterVersion(MailTemplateContext.EmailChange)).toBe(false);
  });

  it('allows a letter for every other purpose, and before one is chosen', () => {
    expect(allowsLetterVersion(MailTemplateContext.Custom)).toBe(true);
    expect(allowsLetterVersion(null)).toBe(true);
  });
});

describe('draftsFromVariants', () => {
  it('keys the saved versions by channel', () => {
    const drafts = draftsFromVariants([
      variant(MailChannel.Mail, { attachmentIds: ['terms', 'contract'] }),
      variant(MailChannel.Letter, {
        letterLayoutId: 'layout-1',
        attachmentIds: ['slip'],
      }),
    ]);

    expect(drafts[MailChannel.Mail]).toEqual({
      subject: 'Subject mail',
      html: '<p>mail</p>',
      sameAsMail: false,
      letterLayoutId: null,
      attachmentIds: ['terms', 'contract'],
      ownAttachments: false,
    });
    expect(drafts[MailChannel.Letter]).toMatchObject({
      letterLayoutId: 'layout-1',
      attachmentIds: ['slip'],
    });
  });

  it('leaves out a channel the template is not written for', () => {
    expect(
      draftsFromVariants([variant(MailChannel.Mail)])[MailChannel.Letter]
    ).toBeUndefined();
  });
});

describe('newVersionDraft', () => {
  it('starts a new version from the one being copied', () => {
    expect(
      newVersionDraft({
        subject: 'Hello',
        html: '<p>Hi</p>',
        sameAsMail: false,
        letterLayoutId: 'layout-1',
        attachmentIds: ['contract'],
        ownAttachments: false,
      })
    ).toEqual({
      subject: 'Hello',
      html: '<p>Hi</p>',
      sameAsMail: false,
      letterLayoutId: null,
      // The documents come along like the text: adapted, not chosen again.
      attachmentIds: ['contract'],
      ownAttachments: false,
    });
  });

  it('starts empty without one to copy', () => {
    const draft = newVersionDraft();

    expect(draft.subject).toBe('');
    expect(draft.html).toContain('<html');
  });
});

describe('variantInputs', () => {
  const toText = (html: string) => `text of ${html}`;

  it('sends the email first, with its plain text and no stationery', () => {
    const inputs = variantInputs(
      {
        [MailChannel.Letter]: {
          subject: 'L',
          html: '<p>l</p>',
          sameAsMail: false,
          letterLayoutId: 'layout-1',
          attachmentIds: ['slip'],
          ownAttachments: false,
        },
        [MailChannel.Mail]: {
          subject: 'M',
          html: '<p>m</p>',
          sameAsMail: false,
          letterLayoutId: 'stale',
          attachmentIds: ['terms', 'contract'],
          ownAttachments: false,
        },
      },
      toText
    );

    expect(inputs).toEqual([
      {
        channel: MailChannel.Mail,
        subject: 'M',
        htmlContent: '<p>m</p>',
        textContent: 'text of <p>m</p>',
        attachmentIds: ['terms', 'contract'],
      },
      {
        channel: MailChannel.Letter,
        subject: 'L',
        htmlContent: '<p>l</p>',
        sameAsMail: false,
        letterLayoutId: 'layout-1',
        attachmentIds: ['slip'],
        ownAttachments: false,
      },
    ]);
  });

  // Without the feature the api refuses them, and leaving them out keeps
  // whatever the versions have.
  it('leaves the documents out where the medium has none', () => {
    const inputs = variantInputs(
      {
        [MailChannel.Mail]: { ...newVersionDraft(), attachmentIds: ['terms'] },
        [MailChannel.Letter]: {
          ...sharedLetterDraft(),
          ownAttachments: true,
          attachmentIds: ['slip'],
        },
      },
      toText,
      { attachments: false }
    );

    for (const input of inputs) {
      expect(input).not.toHaveProperty('attachmentIds');
      expect(input).not.toHaveProperty('ownAttachments');
    }
  });

  it('sends only the versions that exist', () => {
    expect(
      variantInputs(
        {
          [MailChannel.Letter]: {
            subject: 'L',
            html: '',
            sameAsMail: false,
            letterLayoutId: null,
            attachmentIds: [],
            ownAttachments: false,
          },
        },
        toText
      ).map(({ channel }) => channel)
    ).toEqual([MailChannel.Letter]);
  });
});

describe('removedChannels', () => {
  it('names the saved versions the form no longer has', () => {
    expect(
      removedChannels([MailChannel.Mail, MailChannel.Letter], {
        [MailChannel.Mail]: newVersionDraft(),
      })
    ).toEqual([MailChannel.Letter]);
  });

  it('names nothing while every saved version is still there', () => {
    expect(
      removedChannels([MailChannel.Mail], {
        [MailChannel.Mail]: newVersionDraft(),
        [MailChannel.Letter]: newVersionDraft(),
      })
    ).toEqual([]);
  });
});

describe('a letter that says what the email says', () => {
  it('reads the flag of a saved letter', () => {
    expect(
      draftsFromVariants([
        variant(MailChannel.Mail),
        variant(MailChannel.Letter, {
          subject: '',
          htmlContent: '',
          sameAsMail: true,
        }),
      ])[MailChannel.Letter]?.sameAsMail
    ).toBe(true);
  });

  it('starts without words of its own', () => {
    expect(sharedLetterDraft()).toMatchObject({
      subject: '',
      sameAsMail: true,
      letterLayoutId: null,
      attachmentIds: [],
      ownAttachments: false,
    });
  });

  it('is saved without a copy of the email, with its stationery', () => {
    expect(
      variantInputs(
        {
          [MailChannel.Mail]: newVersionDraft(),
          [MailChannel.Letter]: {
            ...sharedLetterDraft(),
            subject: 'left over',
            html: '<p>left over</p>',
            letterLayoutId: 'layout-1',
          },
        },
        html => html
      )[1]
    ).toEqual({
      channel: MailChannel.Letter,
      subject: '',
      htmlContent: '',
      sameAsMail: true,
      letterLayoutId: 'layout-1',
      attachmentIds: [],
      ownAttachments: false,
    });
  });

  const mail = { ...newVersionDraft(), attachmentIds: ['terms', 'contract'] };

  it('prints what the email attaches', () => {
    const drafts = {
      [MailChannel.Mail]: mail,
      // A list left over from when it had its own is neither shown nor saved.
      [MailChannel.Letter]: { ...sharedLetterDraft(), attachmentIds: ['old'] },
    };

    expect(attachmentsFor(drafts, MailChannel.Letter)).toEqual([
      'terms',
      'contract',
    ]);
    expect(variantInputs(drafts, html => html)[1]).toMatchObject({
      attachmentIds: [],
      ownAttachments: false,
    });
  });

  it('prints its own pages once it is given its own, or none', () => {
    const own = (attachmentIds: string[]) => ({
      [MailChannel.Mail]: mail,
      [MailChannel.Letter]: {
        ...sharedLetterDraft(),
        ownAttachments: true,
        attachmentIds,
      },
    });

    expect(attachmentsFor(own(['slip']), MailChannel.Letter)).toEqual(['slip']);
    expect(attachmentsFor(own([]), MailChannel.Letter)).toEqual([]);
    expect(variantInputs(own(['slip']), html => html)[1]).toMatchObject({
      sameAsMail: true,
      attachmentIds: ['slip'],
      ownAttachments: true,
    });
  });
});

describe('attachmentsFor', () => {
  const drafts = {
    [MailChannel.Mail]: { ...newVersionDraft(), attachmentIds: ['terms'] },
    [MailChannel.Letter]: {
      ...newVersionDraft(),
      attachmentIds: ['slip'],
      // Only read for a letter that says what the email says.
      ownAttachments: false,
    },
  };

  it('gives each version with its own text its own documents', () => {
    expect(attachmentsFor(drafts, MailChannel.Mail)).toEqual(['terms']);
    expect(attachmentsFor(drafts, MailChannel.Letter)).toEqual(['slip']);
  });

  it('has none for a version that does not exist', () => {
    expect(
      attachmentsFor({ [MailChannel.Mail]: drafts.mail }, MailChannel.Letter)
    ).toEqual([]);
  });
});
