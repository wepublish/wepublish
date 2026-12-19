import { MailChannel, MailLogType } from '@prisma/client';
import type { Mock } from 'vitest';
import { LetterDeliveryError, LetterSender } from './letter-sender';
import { MailContext } from './mail-context';
import { EMPTY_PURL_DATA } from './mail-data';
import {
  MailController,
  MailControllerConfig,
  mailLogType,
} from './mail.controller';

const runDate = new Date('2026-10-16T02:00:00.000Z');

const address = {
  company: null,
  streetAddress: 'Musterstrasse',
  streetAddressNumber: '7',
  streetAddress2: null,
  streetAddress2Number: null,
  zipCode: '8000',
  city: 'Zürich',
  country: 'CH',
};

const user = () =>
  ({
    id: 'user-1',
    email: 'jane@example.com',
    firstName: 'Jane',
    name: 'Doe',
    // Prisma omits the password everywhere; these stay on the row.
    roleIDs: ['admin'],
    totpEnabled: true,
    totpExempt: false,
  }) as any;

const config = (
  overrides: Partial<MailControllerConfig> = {}
): MailControllerConfig => ({
  mailTemplateId: 'template-1',
  recipient: user(),
  optionalData: { invoice: { id: 'inv-1' } },
  mailType: mailLogType.SubscriptionFlow,
  periodicJobRunDate: runDate,
  daysAwayFromEnding: 3,
  mailSendJobId: null,
  asLetter: true,
  ...overrides,
});

const expectedIdentifier = `${mailLogType.SubscriptionFlow}-${runDate.toISOString()}-3-template-1-user-1`;

function setup({
  preference = { channel: MailChannel.letter },
  configured = true,
  hasAddress = true,
}: {
  preference?: { channel: MailChannel } | null;
  configured?: boolean;
  hasAddress?: boolean;
} = {}) {
  const letterSender: { [K in keyof LetterSender]: Mock } = {
    isConfigured: vi.fn(async () => configured),
    canReceiveLetters: vi.fn(() => hasAddress),
    sendLetter: vi.fn(async () => 'log-1'),
  };

  const prisma = {
    mailLog: { count: vi.fn(async () => 0), create: vi.fn() },
    userAddress: { findUnique: vi.fn(async () => null) },
    user: {
      findUnique: vi.fn(async () => ({
        ...user(),
        address: hasAddress ? address : null,
      })),
    },
    userDeliveryPreference: { findUnique: vi.fn(async () => preference) },
    mailTemplateVariant: {
      // Shows the login link, so the data carries a token.
      findUnique: vi.fn(async () => ({
        id: 'variant-1',
        htmlContent: '<a href="/login?jwt={{jwt}}">Login</a>',
      })),
    },
  };

  const mailContext = {
    mailProvider: { id: 'mailgun' },
    jwtGenerator: vi.fn(async () => 'jwt-1'),
    isPlaceholderEmail: vi.fn(async () => false),
    purlProvider: { purlFor: vi.fn(async () => EMPTY_PURL_DATA) },
    buildMailData: MailContext.prototype.buildMailData,
    sendComposedMail: vi.fn(async () => ({
      subject: 'S',
      providerMessageID: 'msg-1',
    })),
    letterSender,
  } as unknown as MailContext;

  const send = (overrides?: Partial<MailControllerConfig>) =>
    new MailController(
      prisma as any,
      mailContext,
      config(overrides)
    ).sendMail();

  return { send, prisma, mailContext, letterSender };
}

describe('MailController letter mode', () => {
  it('prints the mail as a letter for a user in letter mode', async () => {
    const { send, letterSender, mailContext, prisma } = setup();

    await send();

    expect(letterSender.sendLetter).toHaveBeenCalledWith({
      mailTemplateId: 'template-1',
      recipient: expect.objectContaining({ id: 'user-1', address }),
      data: expect.objectContaining({
        user: expect.objectContaining({ id: 'user-1' }),
        optional: { invoice: { id: 'inv-1' } },
        jwt: 'jwt-1',
      }),
      mailLogId: expect.any(String),
      mailSendJobId: null,
      log: {
        mailIdentifier: expectedIdentifier,
        type: MailLogType.subscriptionFlow,
        subscriptionId: null,
        invoiceId: null,
      },
    });
    // The letter side writes its own log entry.
    expect(mailContext.sendComposedMail).not.toHaveBeenCalled();
    expect(prisma.mailLog.create).not.toHaveBeenCalled();
  });

  it('leaves the authorization fields out of the letter data', async () => {
    const { send, letterSender } = setup();

    await send();

    const { data } = letterSender.sendLetter.mock.calls[0][0];

    expect(data.user.roleIDs).toBeUndefined();
    expect(data.user.totpEnabled).toBeUndefined();
    expect(data.user.totpExempt).toBeUndefined();
  });

  it('keeps mailing an event that is not switched to letters', async () => {
    const { send, letterSender, mailContext, prisma } = setup();

    await send({ asLetter: false });

    expect(prisma.userDeliveryPreference.findUnique).not.toHaveBeenCalled();
    expect(letterSender.sendLetter).not.toHaveBeenCalled();
    expect(mailContext.sendComposedMail).toHaveBeenCalled();
  });

  it('keeps mailing a user without a letter preference', async () => {
    const { send, letterSender, mailContext } = setup({ preference: null });

    await send();

    expect(letterSender.sendLetter).not.toHaveBeenCalled();
    expect(mailContext.sendComposedMail).toHaveBeenCalled();
  });

  it('keeps mailing a user who prefers mail', async () => {
    const { send, letterSender, mailContext } = setup({
      preference: { channel: MailChannel.mail },
    });

    await send();

    expect(letterSender.sendLetter).not.toHaveBeenCalled();
    expect(mailContext.sendComposedMail).toHaveBeenCalled();
  });

  it('falls back to mail while no letter integration is configured', async () => {
    const { send, letterSender, mailContext } = setup({ configured: false });

    await send();

    expect(letterSender.sendLetter).not.toHaveBeenCalled();
    expect(mailContext.sendComposedMail).toHaveBeenCalled();
  });

  it('falls back to mail when the address is unusable', async () => {
    const { send, letterSender, mailContext } = setup({ hasAddress: false });

    await send();

    expect(letterSender.sendLetter).not.toHaveBeenCalled();
    expect(mailContext.sendComposedMail).toHaveBeenCalled();
  });

  it('reports a failed letter as such and writes no second log entry', async () => {
    const { send, letterSender, prisma } = setup();
    letterSender.sendLetter.mockRejectedValue(new Error('vendor down'));

    await expect(send()).rejects.toThrow(LetterDeliveryError);
    expect(prisma.mailLog.create).not.toHaveBeenCalled();
  });

  it('skips a letter already sent in an earlier run', async () => {
    const { send, letterSender, mailContext, prisma } = setup();
    prisma.mailLog.count.mockResolvedValue(1);

    await send({ isRetry: true });

    expect(letterSender.sendLetter).not.toHaveBeenCalled();
    expect(mailContext.sendComposedMail).not.toHaveBeenCalled();
  });

  const invoicePdf = {
    filename: 'RE-1.pdf',
    contentType: 'application/pdf',
    content: Buffer.from('pdf'),
  };

  it('prints a document the caller hands in after the template', async () => {
    const { send, letterSender } = setup();

    await send({ attachment: invoicePdf });

    expect(letterSender.sendLetter).toHaveBeenCalledWith(
      expect.objectContaining({
        attachment: { content: invoicePdf.content, name: 'RE-1.pdf' },
      })
    );
  });

  it('attaches the document the caller hands in to a mail', async () => {
    const { send, mailContext } = setup();

    await send({ letterRecipient: null, attachment: invoicePdf });

    expect(mailContext.sendComposedMail).toHaveBeenCalledWith(
      expect.objectContaining({ attachments: [invoicePdf] })
    );
  });

  it('attaches nothing to a mail when the caller hands in nothing', async () => {
    const { send, mailContext } = setup();

    await send({ letterRecipient: null });

    expect(mailContext.sendComposedMail.mock.calls[0][0]).not.toHaveProperty(
      'attachments'
    );
  });

  // The nightly job decides on paper before it asks the payment provider for
  // the invoice, so the decision is handed in rather than made twice.
  it('trusts a recipient the caller already resolved', async () => {
    const { send, letterSender, prisma } = setup();
    const resolved = { ...user(), address };

    await send({ letterRecipient: resolved });

    expect(prisma.userDeliveryPreference.findUnique).not.toHaveBeenCalled();
    expect(prisma.user.findUnique).not.toHaveBeenCalled();
    expect(letterSender.sendLetter).toHaveBeenCalledWith(
      expect.objectContaining({ recipient: resolved })
    );
  });

  it('mails when the caller resolved the recipient to nobody', async () => {
    const { send, letterSender, mailContext, prisma } = setup();

    await send({ letterRecipient: null });

    expect(prisma.userDeliveryPreference.findUnique).not.toHaveBeenCalled();
    expect(letterSender.sendLetter).not.toHaveBeenCalled();
    expect(mailContext.sendComposedMail).toHaveBeenCalled();
  });

  it('mails as before when no letter sender is wired', async () => {
    const { send, mailContext, prisma } = setup();
    (mailContext as any).letterSender = undefined;

    await send();

    expect(prisma.userDeliveryPreference.findUnique).not.toHaveBeenCalled();
    expect(mailContext.sendComposedMail).toHaveBeenCalled();
  });
});

describe('MailController.recordDeferred', () => {
  it('logs the mail as deferred, with why, under the identifier a send would use', async () => {
    const { prisma, mailContext } = setup();

    await new MailController(
      prisma as any,
      mailContext,
      config()
    ).recordDeferred('The invoice pdf is not available yet');

    expect(prisma.mailLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        state: 'deferred',
        error: 'The invoice pdf is not available yet',
        mailIdentifier: expectedIdentifier,
        recipientEmail: 'jane@example.com',
        mailTemplate: { connect: { id: 'template-1' } },
      }),
    });
    expect(mailContext.sendComposedMail).not.toHaveBeenCalled();
  });
});
