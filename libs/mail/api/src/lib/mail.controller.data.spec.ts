import { MailContext } from './mail-context';
import { EMPTY_PURL_DATA } from './mail-data';
import { MailController, mailLogType } from './mail.controller';

// The password hash and the TOTP secret never reach the mail layer: Prisma
// leaves them out of every user query. What is left are the fields the API
// itself needs for authorization, which no template should print.
const secrets = {
  roleIDs: ['admin'],
  totpEnabled: true,
  totpExempt: false,
  wepublishLoginSubject: 'zitadel-1',
};

const recipient = {
  id: 'user-1',
  email: 'jane@example.com',
  firstName: 'Jane',
  name: 'Doe',
  ...secrets,
} as any;

const storedAddress = {
  userId: 'user-1',
  company: null,
  streetAddress: 'Musterstrasse',
  streetAddressNumber: '1',
  streetAddress2: null,
  streetAddress2Number: null,
  zipCode: '8000',
  city: 'Zürich',
  country: 'CH',
  createdAt: new Date('2026-01-01T00:00:00.000Z'),
  modifiedAt: new Date('2026-01-01T00:00:00.000Z'),
};

/** The data the composed mail is rendered with. */
async function templateData(
  optionalData: Record<string, any>,
  {
    to = recipient,
    address = null,
    findAddress = vi.fn(async () => address),
  }: {
    to?: any;
    address?: typeof storedAddress | null;
    findAddress?: ReturnType<typeof vi.fn>;
  } = {}
) {
  const sendComposedMail = vi.fn(async () => ({
    subject: 'S',
    providerMessageID: 'msg-1',
  }));
  const mailContext = {
    mailProvider: { id: 'mailgun' },
    jwtGenerator: vi.fn(async () => 'jwt-1'),
    purlProvider: { purlFor: vi.fn(async () => EMPTY_PURL_DATA) },
    isPlaceholderEmail: vi.fn(async () => false),
    buildMailData: MailContext.prototype.buildMailData,
    sendComposedMail,
  } as unknown as MailContext;
  const prisma = {
    mailLog: { count: vi.fn(async () => 0), create: vi.fn() },
    mailTemplateVariant: { findUnique: vi.fn(async () => null) },
    userAddress: { findUnique: findAddress },
  } as any;

  await new MailController(prisma, mailContext, {
    mailTemplateId: 'template-1',
    recipient: to,
    optionalData,
    mailType: mailLogType.SubscriptionFlow,
  }).sendMail();

  return sendComposedMail.mock.calls[0][0].data;
}

describe('MailController template data', () => {
  it('strips the secrets off the recipient', async () => {
    const data = await templateData({});

    expect(data.user).toEqual({
      id: 'user-1',
      email: 'jane@example.com',
      firstName: 'Jane',
      name: 'Doe',
      address: null,
    });
  });

  // The nightly job hands the subscription in with its user relation.
  it('strips the secrets off users nested in the optional data', async () => {
    const data = await templateData({
      subscriptionToCreateInvoice: {
        id: 'sub-1',
        user: { id: 'user-1', name: 'Doe', ...secrets },
      },
      invoice: { id: 'inv-1' },
    });

    expect(data.optional.subscriptionToCreateInvoice.user).toEqual({
      id: 'user-1',
      name: 'Doe',
    });
    expect(data.optional.invoice).toEqual({ id: 'inv-1' });
  });

  it('keeps dates, arrays and buffers in the optional data as they are', async () => {
    const dueAt = new Date('2026-12-17T00:00:00.000Z');
    const pdf = Buffer.from('pdf');
    const data = await templateData({
      invoice: { dueAt, items: [{ amount: 100 }], pdf },
    });

    expect(data.optional.invoice.dueAt).toBe(dueAt);
    expect(data.optional.invoice.items).toEqual([{ amount: 100 }]);
    expect(data.optional.invoice.pdf).toBe(pdf);
  });

  it('leaves the data the caller handed in untouched', async () => {
    const optionalData = { user: { id: 'user-1', ...secrets } };

    await templateData(optionalData);

    expect(optionalData.user.roleIDs).toEqual(['admin']);
  });
});

// The login link, the nightly flow mails, renewals and others hand over the
// user without the address; what a template shows must not depend on the sender.
describe("MailController: the recipient's address", () => {
  it('is looked up when the sender did not bring it along', async () => {
    const findAddress = vi.fn(async () => storedAddress);

    const data = await templateData({}, { findAddress });

    expect(findAddress).toHaveBeenCalledWith({ where: { userId: 'user-1' } });
    expect(data.user.address).toMatchObject({
      streetAddress: 'Musterstrasse',
      zipCode: '8000',
      city: 'Zürich',
    });
  });

  it('stays empty for a user who has none', async () => {
    const data = await templateData({}, { address: null });

    expect(data.user.address).toBeNull();
  });

  it('is not looked up again when the sender brought it along', async () => {
    const findAddress = vi.fn(async () => storedAddress);

    const known = await templateData(
      {},
      { findAddress, to: { ...recipient, address: { city: 'Bern' } } }
    );
    const none = await templateData(
      {},
      { findAddress, to: { ...recipient, address: null } }
    );

    expect(findAddress).not.toHaveBeenCalled();
    expect(known.user.address).toEqual({ city: 'Bern' });
    expect(none.user.address).toBeNull();
  });
});

describe('MailController login codes', () => {
  // `template` is what the mail variant says; null: no variant to read.
  async function purlRequestsFor(template: Record<string, unknown> | null) {
    const purlFor = vi.fn(async () => EMPTY_PURL_DATA);
    const mailContext = {
      mailProvider: { id: 'mailgun' },
      jwtGenerator: vi.fn(async () => 'jwt-1'),
      purlProvider: { purlFor },
      isPlaceholderEmail: vi.fn(async () => false),
      buildMailData: MailContext.prototype.buildMailData,
      sendComposedMail: vi.fn(async () => ({
        subject: 'S',
        providerMessageID: 'msg-1',
      })),
    } as unknown as MailContext;
    const prisma = {
      mailLog: { count: vi.fn(async () => 0), create: vi.fn() },
      userAddress: { findUnique: vi.fn(async () => null) },
      mailTemplateVariant: {
        findUnique: vi.fn(async ({ where }: any) =>
          template && where.templateId_channel.channel === 'mail' ?
            { sameAsMail: false, ...template }
          : null
        ),
      },
    } as any;

    await new MailController(prisma, mailContext, {
      mailTemplateId: 'template-1',
      recipient,
      optionalData: {},
      mailType: mailLogType.SubscriptionFlow,
    }).sendMail();

    return purlFor.mock.calls.length;
  }

  it('issues no login code for a mail that does not show one', async () => {
    expect(
      await purlRequestsFor({
        subject: 'Ihr Abo',
        htmlContent: '<p>Hallo {{user_firstName}}</p>',
        textContent: null,
      })
    ).toBe(0);
  });

  it('issues the login code for a mail that shows it', async () => {
    expect(
      await purlRequestsFor({
        subject: 'Ihr Abo',
        htmlContent: '<p>Ihr Code: {{purlCode}}</p>',
        textContent: null,
      })
    ).toBe(1);
  });

  it('issues it for a template kept at the mail provider, whose placeholders are unknown', async () => {
    expect(await purlRequestsFor(null)).toBe(1);
  });
});

// The words of a template live on its variants; the template's own content
// columns are an empty (or stale) pre-variant copy.
describe('MailController reads the placeholders from the variant it sends', () => {
  const EMPTY = { subject: '', htmlContent: '', textContent: null };

  async function send(mailVariant: Record<string, unknown>) {
    const purlFor = vi.fn(async () => EMPTY_PURL_DATA);
    const sendComposedMail = vi.fn(async () => ({
      subject: 'S',
      providerMessageID: 'msg-1',
    }));
    const mailContext = {
      mailProvider: { id: 'mailgun' },
      jwtGenerator: vi.fn(async () => 'jwt-1'),
      purlProvider: { purlFor },
      isPlaceholderEmail: vi.fn(async () => false),
      buildMailData: MailContext.prototype.buildMailData,
      sendComposedMail,
    } as unknown as MailContext;
    const prisma = {
      mailLog: { count: vi.fn(async () => 0), create: vi.fn() },
      userAddress: { findUnique: vi.fn(async () => null) },
      mailTemplate: {
        // The stale pre-variant copy: it must not decide anything.
        findUnique: vi.fn(async () => ({
          ...EMPTY,
          htmlContent: '<p>alt: {{purlCode}}</p>',
        })),
      },
      mailTemplateVariant: {
        findUnique: vi.fn(async ({ where }: any) =>
          where.templateId_channel.channel === 'mail' ?
            { ...EMPTY, sameAsMail: false, ...mailVariant }
          : null
        ),
      },
    } as any;

    await new MailController(prisma, mailContext, {
      mailTemplateId: 'template-1',
      recipient,
      optionalData: {},
      mailType: mailLogType.UserFlow,
    }).sendMail();

    return {
      jwt: (sendComposedMail.mock.calls[0] as any)[0].data.jwt,
      purlRequests: purlFor.mock.calls.length,
    };
  }

  it('puts the login link into a mail whose variant shows {{jwt}}', async () => {
    const { jwt } = await send({
      htmlContent:
        '<a href="https://www.zwoelf.ch/login?jwt={{jwt}}">Login</a>',
    });

    expect(jwt).toBe('jwt-1');
  });

  it('issues the login code a variant shows', async () => {
    const { purlRequests } = await send({
      htmlContent: '<p>Ihr Code: {{purlCode}}</p>',
    });

    expect(purlRequests).toBe(1);
  });

  it('issues no login code when only the stale template copy shows one', async () => {
    const { purlRequests } = await send({
      htmlContent: '<p>Hallo {{user_firstName}}</p>',
    });

    expect(purlRequests).toBe(0);
  });
});
