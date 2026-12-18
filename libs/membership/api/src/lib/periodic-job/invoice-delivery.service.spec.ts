import {
  MailChannel,
  MailLogState,
  PaymentPeriodicity,
  PaymentState,
  PrismaClient,
  SubscriptionEvent,
  User,
} from '@prisma/client';
import { MailContext, MailProviderRecipientError } from '@wepublish/mail/api';
import { PaymentsService } from '@wepublish/payment/api';
import { Action } from '../subscription-event-dictionary/subscription-event-dictionary.type';
import { InvoiceDeliveryService } from './invoice-delivery.service';

const user = { id: 'user-1', email: 'jane@example.com' } as User;
const subscription: any = {
  id: 'sub-1',
  userID: 'user-1',
  memberPlanID: 'mp-1',
  paymentMethodID: 'pm-1',
  autoRenew: true,
  paymentPeriodicity: PaymentPeriodicity.yearly,
  user,
};
const invoice: any = { id: 'inv-1', items: [] };
const intent = {
  intentID: '42',
  intentSecret: '',
  intentData: '{"id":42}',
  state: PaymentState.submitted,
};

const flow = (sendAsLetter: boolean) => ({
  id: 'default-flow',
  default: true,
  memberPlanId: null,
  autoRenewal: [],
  legacy: [true, false],
  periodicities: [],
  paymentMethods: [],
  intervals: [
    {
      id: 'interval-invoice-creation',
      event: SubscriptionEvent.INVOICE_CREATION,
      daysAwayFromEnding: -14,
      mailTemplate: { id: 'mt-4' },
      sendAsLetter,
    },
  ],
});

function setup({ letters = false }: { letters?: boolean } = {}) {
  const provider = {
    createRemoteInvoice: vi.fn(async () => ({ intent })),
    renderRemoteInvoice: vi.fn(async () => undefined),
    markRemoteInvoiceSent: vi.fn(async () => undefined),
    deliversInvoiceItself: vi.fn(async () => true),
  };
  const letterSender = {
    isConfigured: vi.fn(async () => true),
    canReceiveLetters: vi.fn(() => true),
    sendLetter: vi.fn(async () => 'log-1'),
  };
  const prisma = {
    subscriptionFlow: { findMany: vi.fn(async () => [flow(letters)]) },
    payment: {
      create: vi.fn(async ({ data }) => ({ id: 'pay-1', ...data })),
      update: vi.fn(),
      delete: vi.fn(),
      deleteMany: vi.fn(),
    },
    subscriptionPeriod: { deleteMany: vi.fn() },
    invoiceItem: { deleteMany: vi.fn() },
    invoice: { delete: vi.fn() },
    // A mail looks up the address its sender did not bring along.
    userAddress: { findUnique: vi.fn(async () => null) },
    mailLog: {
      count: vi.fn(async () => 0),
      create: vi.fn(),
      findFirst: vi.fn(async (): Promise<unknown> => null),
    },
    mailTemplate: { findUnique: vi.fn(async () => null) },
    userDeliveryPreference: {
      findUnique: vi.fn(async () =>
        letters ? { channel: MailChannel.letter } : null
      ),
    },
    mailTemplateVariant: {
      findUnique: vi.fn(async () => ({ id: 'variant-1' })),
    },
    user: {
      findUnique: vi.fn(async () => ({
        ...user,
        address: { city: 'Bern', country: 'CH' },
      })),
    },
    $transaction: vi.fn(async (operations: unknown[]) =>
      Promise.all(operations)
    ),
  };
  const mailContext = {
    mailProvider: { id: 'fakeMail' },
    jwtGenerator: vi.fn(async () => 'jwt-1'),
    sendComposedMail: vi.fn(async () => ({ subject: 'S' })),
    isPlaceholderEmail: vi.fn(async () => false),
    purlProvider: {
      purlFor: vi.fn(async () => ({ purlCode: '', purlQr: '' })),
      samplePurl: vi.fn(async () => ({ purlCode: '', purlQr: '' })),
    },
    buildMailData: MailContext.prototype.buildMailData,
    letterSender,
  };
  const payments = {
    findPaymentProviderByPaymentMethodeId: vi.fn(async () => provider),
    findByInvoiceId: vi.fn(async (): Promise<unknown[]> => []),
  };

  const service = new InvoiceDeliveryService(
    prisma as unknown as PrismaClient,
    mailContext as unknown as MailContext,
    payments as unknown as PaymentsService
  );

  return { service, provider, letterSender, prisma, mailContext, payments };
}

describe('InvoiceDeliveryService.deliverRenewal', () => {
  it('has the provider create the invoice, keeps it as a payment and sends the invoice-creation mail', async () => {
    const { service, provider, prisma, mailContext } = setup();

    await service.deliverRenewal(subscription, invoice);

    expect(provider.createRemoteInvoice).toHaveBeenCalledWith(
      expect.objectContaining({
        invoice: expect.objectContaining({ id: 'inv-1' }),
        channel: MailChannel.mail,
      })
    );
    expect(prisma.payment.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ intentID: '42' }),
      })
    );
    expect(mailContext.sendComposedMail).toHaveBeenCalledTimes(1);
    expect(prisma.mailLog.create.mock.calls[0][0].data).toMatchObject({
      subscription: { connect: { id: 'sub-1' } },
      invoice: { connect: { id: 'inv-1' } },
    });
  });

  it('sends the invoice-creation mail only once, the editor is waiting for it', async () => {
    const { service, mailContext } = setup();

    await service.deliverRenewal(subscription, invoice);

    expect(mailContext.sendComposedMail).toHaveBeenCalledWith(
      expect.objectContaining({ retryTransient: false })
    );
  });

  it('prints the invoice after the letter for a reader in letter mode', async () => {
    const { service, provider, letterSender, mailContext } = setup({
      letters: true,
    });
    provider.createRemoteInvoice.mockResolvedValue({
      intent,
      document: { content: Buffer.from('pdf'), name: 'RE-1.pdf', mime: 'x' },
    });

    await service.deliverRenewal(subscription, invoice);

    expect(letterSender.sendLetter).toHaveBeenCalledWith(
      expect.objectContaining({
        attachment: { content: Buffer.from('pdf'), name: 'RE-1.pdf' },
      })
    );
    expect(mailContext.sendComposedMail).not.toHaveBeenCalled();
  });

  it('mails the invoice-creation mail without the pdf when the provider emails the invoice itself', async () => {
    const { service, mailContext } = setup();

    await service.deliverRenewal(subscription, invoice);

    expect(mailContext.sendComposedMail.mock.calls[0][0]).not.toHaveProperty(
      'attachments'
    );
  });

  describe('when we.publish delivers the invoices', () => {
    const pdf = {
      content: Buffer.from('pdf'),
      name: 'RE-1.pdf',
      mime: 'application/pdf',
    };

    it('attaches the pdf to the invoice-creation mail', async () => {
      const { service, provider, mailContext } = setup();
      provider.deliversInvoiceItself.mockResolvedValue(false);
      provider.createRemoteInvoice.mockResolvedValue({
        intent,
        document: pdf,
      });

      await service.deliverRenewal(subscription, invoice);

      expect(mailContext.sendComposedMail).toHaveBeenCalledWith(
        expect.objectContaining({
          attachments: [
            {
              filename: 'RE-1.pdf',
              contentType: 'application/pdf',
              content: pdf.content,
            },
          ],
        })
      );
    });

    // Bexio sends nothing then; the night sweep mails it once there is a pdf.
    it('leaves the mail to the night sweep when the provider rendered no pdf', async () => {
      const { service, provider, mailContext, prisma } = setup();
      provider.deliversInvoiceItself.mockResolvedValue(false);
      provider.createRemoteInvoice.mockResolvedValue({
        intent,
        deliveryError: 'pdf failed',
      });

      await expect(
        service.deliverRenewal(subscription, invoice)
      ).resolves.toBeUndefined();

      expect(mailContext.sendComposedMail).not.toHaveBeenCalled();
      // The entry is what tells the sweep this mail is still owed — and the
      // editor why the reader is waiting.
      expect(prisma.mailLog.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          state: 'deferred',
          mailTemplate: { connect: { id: 'mt-4' } },
          error: expect.stringContaining('pdf'),
        }),
      });
    });
  });

  describe('telling the provider that its invoice was sent', () => {
    const pdf = {
      content: Buffer.from('pdf'),
      name: 'RE-1.pdf',
      mime: 'application/pdf',
    };
    const payment = { id: 'pay-1', intentID: '42', paymentMethodID: 'pm-1' };

    function delivering(options: { letters?: boolean } = {}) {
      const context = setup(options);
      context.provider.deliversInvoiceItself.mockResolvedValue(false);
      context.provider.createRemoteInvoice.mockResolvedValue({
        intent,
        document: pdf,
      });
      context.payments.findByInvoiceId.mockResolvedValue([payment]);

      return context;
    }

    it('does so once the mail with the invoice was handed over', async () => {
      const { service, provider } = delivering();

      await service.deliverRenewal(subscription, invoice);

      expect(provider.markRemoteInvoiceSent).toHaveBeenCalledTimes(1);
      expect(provider.markRemoteInvoiceSent).toHaveBeenCalledWith({ payment });
    });

    it('does so once the letter with the invoice was handed over', async () => {
      const { service, provider, letterSender } = delivering({ letters: true });

      await service.deliverRenewal(subscription, invoice);

      expect(letterSender.sendLetter).toHaveBeenCalledTimes(1);
      expect(provider.markRemoteInvoiceSent).toHaveBeenCalledWith({ payment });
    });

    it('does not when the mail was refused', async () => {
      const { service, provider, mailContext } = delivering();
      mailContext.sendComposedMail.mockRejectedValue(
        new MailProviderRecipientError('jane@example.com', 'hard-bounce')
      );

      await service.deliverRenewal(subscription, invoice);

      expect(provider.markRemoteInvoiceSent).not.toHaveBeenCalled();
    });

    it('does not when the invoice is left to the night sweep', async () => {
      const { service, provider } = delivering();
      provider.createRemoteInvoice.mockResolvedValue({
        intent,
        deliveryError: 'pdf failed',
      });

      await service.deliverRenewal(subscription, invoice);

      expect(provider.markRemoteInvoiceSent).not.toHaveBeenCalled();
    });

    // The provider's own email marks it; the cover mail carries no invoice.
    it('does not when the provider emailed the invoice itself', async () => {
      const { service, provider, payments, mailContext } = setup();
      payments.findByInvoiceId.mockResolvedValue([payment]);

      await service.deliverRenewal(subscription, invoice);

      expect(mailContext.sendComposedMail).toHaveBeenCalledTimes(1);
      expect(provider.markRemoteInvoiceSent).not.toHaveBeenCalled();
    });

    // The reader has the invoice; a provider outage must not undo that.
    it('keeps the delivery when the provider cannot be told', async () => {
      const { service, provider, mailContext } = delivering();
      provider.markRemoteInvoiceSent.mockRejectedValue(new Error('bexio down'));

      await expect(
        service.deliverRenewal(subscription, invoice)
      ).resolves.toBeUndefined();

      expect(mailContext.sendComposedMail).toHaveBeenCalledTimes(1);
    });
  });

  it('notes no deferred mail for a reader in letter mode', async () => {
    // The letter sweep finds them by their delivery preference.
    const { service, provider, prisma } = setup({ letters: true });
    provider.createRemoteInvoice.mockResolvedValue({
      intent,
      deliveryError: 'pdf failed',
    });

    await service.deliverRenewal(subscription, invoice);

    expect(prisma.mailLog.create).not.toHaveBeenCalled();
  });

  // The editor sees the error, with the provider's reason; the invoice is
  // gone, so they can simply retry.
  it('fails and removes the invoice when the provider could not create it', async () => {
    const { service, provider, prisma, mailContext } = setup();
    provider.createRemoteInvoice.mockRejectedValue(new Error('bexio down'));

    await expect(service.deliverRenewal(subscription, invoice)).rejects.toThrow(
      /could not create the invoice.*bexio down/
    );

    expect(prisma.invoice.delete).toHaveBeenCalledWith({
      where: { id: 'inv-1' },
    });
    expect(mailContext.sendComposedMail).not.toHaveBeenCalled();
  });

  it('leaves the letter to the night sweep when the provider rendered no pdf', async () => {
    const { service, provider, letterSender, mailContext } = setup({
      letters: true,
    });
    provider.createRemoteInvoice.mockResolvedValue({
      intent,
      deliveryError: 'pdf failed',
    });

    await expect(
      service.deliverRenewal(subscription, invoice)
    ).resolves.toBeUndefined();

    expect(letterSender.sendLetter).not.toHaveBeenCalled();
    expect(mailContext.sendComposedMail).not.toHaveBeenCalled();
  });

  it('fails when the flow has no invoice-creation event', async () => {
    const { service, prisma, provider } = setup();
    prisma.subscriptionFlow.findMany.mockResolvedValue([
      { ...flow(false), intervals: [] },
    ]);

    await expect(service.deliverRenewal(subscription, invoice)).rejects.toThrow(
      'No invoice creation found'
    );
    expect(provider.createRemoteInvoice).not.toHaveBeenCalled();
  });
});

describe('InvoiceDeliveryService.isRepeatDue', () => {
  const tonight = new Date(2026, 11, 20);
  const daysAgo = (days: number) => ({
    // The night job runs at three.
    sentDate: new Date(2026, 11, 20 - days, 3),
  });
  const failed = (repeat: Partial<Action> = {}): Action => ({
    type: SubscriptionEvent.RENEWAL_FAILED,
    daysAwayFromEnding: null,
    mailTemplateId: 'mt-failed',
    sendAsLetter: true,
    mailRepeatDays: 1,
    letterRepeatDays: null,
    ...repeat,
  });

  it('is due while nothing went out for the invoice yet', async () => {
    const { service, prisma } = setup();

    await expect(
      service.isRepeatDue(
        failed({ mailRepeatDays: null }),
        user,
        'inv-1',
        tonight
      )
    ).resolves.toBe(true);

    expect(prisma.mailLog.findFirst).toHaveBeenCalledWith({
      where: {
        invoiceId: 'inv-1',
        mailTemplateId: 'mt-failed',
        state: {
          notIn: [
            MailLogState.rejected,
            MailLogState.deferred,
            MailLogState.canceled,
          ],
        },
      },
      orderBy: { sentDate: 'desc' },
    });
  });

  it('is due every night at one day, as it always was', async () => {
    const { service, prisma } = setup();
    prisma.mailLog.findFirst.mockResolvedValue(daysAgo(1));

    await expect(
      service.isRepeatDue(failed(), user, 'inv-1', tonight)
    ).resolves.toBe(true);
  });

  it.each([
    [3, false],
    [6, false],
    [7, true],
    [9, true],
  ])(
    'at every 7 days and %s days after the last one, due is %s',
    async (days, due) => {
      const { service, prisma } = setup();
      prisma.mailLog.findFirst.mockResolvedValue(daysAgo(days));

      await expect(
        service.isRepeatDue(
          failed({ mailRepeatDays: 7 }),
          user,
          'inv-1',
          tonight
        )
      ).resolves.toBe(due);
    }
  );

  it('is never due again when the message goes out once only', async () => {
    const { service, prisma } = setup();
    prisma.mailLog.findFirst.mockResolvedValue(daysAgo(200));

    await expect(
      service.isRepeatDue(
        failed({ mailRepeatDays: null }),
        user,
        'inv-1',
        tonight
      )
    ).resolves.toBe(false);
  });

  it('goes by the days of the letter for a reader in letter mode', async () => {
    const { service, prisma } = setup({ letters: true });
    prisma.mailLog.findFirst.mockResolvedValue(daysAgo(10));

    await expect(
      service.isRepeatDue(
        failed({ mailRepeatDays: 1, letterRepeatDays: 14 }),
        user,
        'inv-1',
        tonight
      )
    ).resolves.toBe(false);
    await expect(
      service.isRepeatDue(
        failed({ mailRepeatDays: null, letterRepeatDays: 10 }),
        user,
        'inv-1',
        tonight
      )
    ).resolves.toBe(true);
  });

  it('goes by the days of the email for a letter reader whose event is not printed', async () => {
    const { service, prisma } = setup({ letters: true });
    prisma.mailLog.findFirst.mockResolvedValue(daysAgo(1));

    await expect(
      service.isRepeatDue(
        failed({ sendAsLetter: false, letterRepeatDays: 14 }),
        user,
        'inv-1',
        tonight
      )
    ).resolves.toBe(true);
  });

  it('is not due on a night caught up later that lies before the last one sent', async () => {
    const { service, prisma } = setup();
    prisma.mailLog.findFirst.mockResolvedValue(daysAgo(-2));

    await expect(
      service.isRepeatDue(failed(), user, 'inv-1', tonight)
    ).resolves.toBe(false);
  });

  it('has nothing to repeat without a template', async () => {
    const { service, prisma } = setup();

    await expect(
      service.isRepeatDue(
        failed({ mailTemplateId: null }),
        user,
        'inv-1',
        tonight
      )
    ).resolves.toBe(false);
    expect(prisma.mailLog.findFirst).not.toHaveBeenCalled();
  });
});
