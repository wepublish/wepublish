import {
  ChallengeProviderType,
  MailProviderType,
  PaymentProviderType,
  PrismaClient,
  SyncProviderType,
  TrackingPixelProviderType,
} from '@prisma/client';
import { SettingName } from '../../settings/api/src/lib/setting';

const seedSettings = (prisma: PrismaClient) =>
  [
    prisma.setting.upsert({
      where: {
        name: SettingName.PEERING_TIMEOUT_MS,
      },
      update: {},
      create: {
        name: SettingName.PEERING_TIMEOUT_MS,
        value: 3000,
        settingRestriction: { minValue: 1000, maxValue: 10000 },
      },
    }),
    prisma.setting.upsert({
      where: {
        name: SettingName.SESSION_TTL_DAYS,
      },
      update: {},
      create: {
        name: SettingName.SESSION_TTL_DAYS,
        value: 7,
        settingRestriction: { minValue: 1, maxValue: 365 },
      },
    }),
    prisma.setting.upsert({
      where: {
        name: SettingName.ALLOW_GUEST_COMMENTING,
      },
      update: {},
      create: {
        name: SettingName.ALLOW_GUEST_COMMENTING,
        value: false,
        settingRestriction: { allowedValues: { boolChoice: true } },
      },
    }),
    prisma.setting.upsert({
      where: {
        name: SettingName.ALLOW_GUEST_COMMENT_RATING,
      },
      update: {},
      create: {
        name: SettingName.ALLOW_GUEST_COMMENT_RATING,
        value: false,
        settingRestriction: { allowedValues: { boolChoice: true } },
      },
    }),
    prisma.setting.upsert({
      where: {
        name: SettingName.ALLOW_GUEST_POLL_VOTING,
      },
      update: {},
      create: {
        name: SettingName.ALLOW_GUEST_POLL_VOTING,
        value: false,
        settingRestriction: { allowedValues: { boolChoice: true } },
      },
    }),
    prisma.setting.upsert({
      where: {
        name: SettingName.SEND_LOGIN_JWT_EXPIRES_MIN,
      },
      update: {},
      create: {
        name: SettingName.SEND_LOGIN_JWT_EXPIRES_MIN,
        value: 10080,
        settingRestriction: { minValue: 1, maxValue: 10080 },
      },
    }),
    prisma.setting.upsert({
      where: {
        name: SettingName.RESET_PASSWORD_JWT_EXPIRES_MIN,
      },
      update: {},
      create: {
        name: SettingName.RESET_PASSWORD_JWT_EXPIRES_MIN,
        value: 1440,
        settingRestriction: { minValue: 1, maxValue: 10080 },
      },
    }),
    prisma.setting.upsert({
      where: {
        name: SettingName.LOGIN_CODE_ENABLED,
      },
      update: {},
      create: {
        name: SettingName.LOGIN_CODE_ENABLED,
        value: false,
        settingRestriction: { allowedValues: { boolChoice: true } },
      },
    }),
    prisma.setting.upsert({
      where: {
        name: SettingName.LOGIN_CODE_MAX_USES,
      },
      update: {},
      create: {
        name: SettingName.LOGIN_CODE_MAX_USES,
        value: 5,
        settingRestriction: { minValue: 1, maxValue: 100 },
      },
    }),
    prisma.setting.upsert({
      where: {
        name: SettingName.LOGIN_CODE_VALID_DAYS,
      },
      update: {},
      create: {
        name: SettingName.LOGIN_CODE_VALID_DAYS,
        value: 90,
        settingRestriction: { minValue: 1, maxValue: 365 },
      },
    }),
    prisma.setting.upsert({
      where: {
        name: SettingName.LOGIN_CODE_SECOND_FACTOR,
      },
      update: {},
      create: {
        name: SettingName.LOGIN_CODE_SECOND_FACTOR,
        value: 'none',
        settingRestriction: {
          allowedValues: {
            stringChoice: [
              'none',
              'postalCode',
              'city',
              'firstName',
              'lastName',
            ],
          },
        },
      },
    }),
    prisma.setting.upsert({
      where: {
        name: SettingName.PLACEHOLDER_EMAIL_PATTERNS,
      },
      update: {},
      create: {
        name: SettingName.PLACEHOLDER_EMAIL_PATTERNS,
        value: '',
        settingRestriction: { inputLength: 1000 },
      },
    }),
    prisma.setting.upsert({
      where: {
        name: SettingName.MAKE_NEW_SUBSCRIBERS_API_PUBLIC,
      },
      update: {},
      create: {
        name: SettingName.MAKE_NEW_SUBSCRIBERS_API_PUBLIC,
        value: false,
        settingRestriction: { allowedValues: { boolChoice: true } },
      },
    }),
    prisma.setting.upsert({
      where: {
        name: SettingName.MAKE_ACTIVE_SUBSCRIBERS_API_PUBLIC,
      },
      update: {},
      create: {
        name: SettingName.MAKE_ACTIVE_SUBSCRIBERS_API_PUBLIC,
        value: false,
        settingRestriction: { allowedValues: { boolChoice: true } },
      },
    }),
    prisma.setting.upsert({
      where: {
        name: SettingName.MAKE_RENEWING_SUBSCRIBERS_API_PUBLIC,
      },
      update: {},
      create: {
        name: SettingName.MAKE_RENEWING_SUBSCRIBERS_API_PUBLIC,
        value: false,
        settingRestriction: { allowedValues: { boolChoice: true } },
      },
    }),
    prisma.setting.upsert({
      where: {
        name: SettingName.MAKE_NEW_DEACTIVATIONS_API_PUBLIC,
      },
      update: {},
      create: {
        name: SettingName.MAKE_NEW_DEACTIVATIONS_API_PUBLIC,
        value: false,
        settingRestriction: { allowedValues: { boolChoice: true } },
      },
    }),
    prisma.setting.upsert({
      where: {
        name: SettingName.MAKE_EXPECTED_REVENUE_API_PUBLIC,
      },
      update: {},
      create: {
        name: SettingName.MAKE_EXPECTED_REVENUE_API_PUBLIC,
        value: false,
        settingRestriction: { allowedValues: { boolChoice: true } },
      },
    }),
    prisma.setting.upsert({
      where: {
        name: SettingName.MAKE_REVENUE_API_PUBLIC,
      },
      update: {},
      create: {
        name: SettingName.MAKE_REVENUE_API_PUBLIC,
        value: false,
        settingRestriction: { allowedValues: { boolChoice: true } },
      },
    }),
    prisma.setting.upsert({
      where: {
        name: SettingName.COMMENT_CHAR_LIMIT,
      },
      update: {},
      create: {
        name: SettingName.COMMENT_CHAR_LIMIT,
        value: 1000,
        settingRestriction: { allowedValues: { minValue: 0, maxValue: 10000 } },
      },
    }),
    prisma.setting.upsert({
      where: {
        name: SettingName.ALLOW_COMMENT_EDITING,
      },
      update: {},
      create: {
        name: SettingName.ALLOW_COMMENT_EDITING,
        value: false,
        settingRestriction: { allowedValues: { boolChoice: true } },
      },
    }),
    prisma.setting.upsert({
      where: {
        name: SettingName.SHOW_PENDING_WHEN_NOT_PUBLISHED,
      },
      update: {},
      create: {
        name: SettingName.SHOW_PENDING_WHEN_NOT_PUBLISHED,
        value: false,
        settingRestriction: { allowedValues: { boolChoice: true } },
      },
    }),
    prisma.setting.upsert({
      where: {
        name: SettingName.NEW_ARTICLE_PAYWALL,
      },
      update: {},
      create: {
        name: SettingName.NEW_ARTICLE_PAYWALL,
        value: '',
        settingRestriction: null,
      },
    }),
    prisma.setting.upsert({
      where: {
        name: SettingName.NEW_ARTICLE_PEERING,
      },
      update: {},
      create: {
        name: SettingName.NEW_ARTICLE_PEERING,
        value: true,
        settingRestriction: { allowedValues: { boolChoice: true } },
      },
    }),
    prisma.setting.upsert({
      where: {
        name: SettingName.SUBSCRIPTION_UPGRADE_BILLS_FULL_DIFFERENCE,
      },
      update: {},
      create: {
        name: SettingName.SUBSCRIPTION_UPGRADE_BILLS_FULL_DIFFERENCE,
        value: false,
        settingRestriction: { allowedValues: { boolChoice: true } },
      },
    }),
    prisma.setting.upsert({
      where: {
        name: SettingName.EMAIL_QUALITY_UNRESPONSIVE_AFTER_DAYS,
      },
      update: {},
      create: {
        name: SettingName.EMAIL_QUALITY_UNRESPONSIVE_AFTER_DAYS,
        value: 180,
        settingRestriction: { minValue: 1, maxValue: 3650 },
      },
    }),
    prisma.setting.upsert({
      where: {
        name: SettingName.SUBSCRIPTION_EXTEND_WINDOW_DAYS,
      },
      update: {},
      create: {
        name: SettingName.SUBSCRIPTION_EXTEND_WINDOW_DAYS,
        value: 30,
        settingRestriction: { minValue: 0, maxValue: 366 },
      },
    }),
    prisma.setting.upsert({
      where: {
        name: SettingName.PRINT_ISSUES_PER_YEAR,
      },
      update: {},
      create: {
        name: SettingName.PRINT_ISSUES_PER_YEAR,
        value: 0,
        settingRestriction: { minValue: 0, maxValue: 52 },
      },
    }),
    prisma.setting.upsert({
      where: {
        name: SettingName.PRINT_ISSUE_NUMBERING,
      },
      update: {},
      create: {
        name: SettingName.PRINT_ISSUE_NUMBERING,
        value: 'perYear',
        settingRestriction: {
          allowedValues: { stringChoice: ['perYear', 'continuous'] },
        },
      },
    }),
    prisma.setting.upsert({
      where: {
        name: SettingName.PRINT_ISSUE_COUNTING,
      },
      update: {},
      create: {
        name: SettingName.PRINT_ISSUE_COUNTING,
        value: 'perPeriod',
        settingRestriction: {
          allowedValues: { stringChoice: ['perPeriod', 'perCopy'] },
        },
      },
    }),
    prisma.setting.upsert({
      where: {
        name: SettingName.PRINT_ISSUE_LABEL_FORMAT,
      },
      update: {},
      create: {
        name: SettingName.PRINT_ISSUE_LABEL_FORMAT,
        value: '{range}.{yy}',
      },
    }),
    prisma.setting.upsert({
      where: {
        name: SettingName.PRINT_EXPORT_DEFAULTS,
      },
      update: {},
      create: {
        name: SettingName.PRINT_EXPORT_DEFAULTS,
        value: {
          memberPlanIds: null,
          includeBexio: true,
          bexioKindIds: null,
          includeOpen: true,
          includeUpcoming: false,
        },
      },
    }),
    // Neue Wege's bexio kinds, by the contact group of who pays (as bexio is
    // kept there since Nov 2026); every other medium starts without any
    prisma.setting.upsert({
      where: {
        name: SettingName.PRINT_BEXIO_KINDS,
      },
      update: {},
      create: {
        name: SettingName.PRINT_BEXIO_KINDS,
        value: [
          {
            id: 'nw-geschenkabo',
            label: 'Geschenkabo',
            word: 'NW Abo Schenker:in',
            refersTo: 'groupInvoice',
          },
          {
            id: 'nw-broker',
            label: 'Broker-Abo',
            word: 'NW Broker',
            refersTo: 'group',
          },
          {
            id: 'nw-einzelheft',
            label: 'Einzelheft',
            word: 'Einzelheft',
            refersTo: 'issue',
          },
        ],
      },
    }),
    prisma.setting.upsert({
      where: {
        name: SettingName.EMAIL_QUALITY_MIN_MAILS_FOR_UNRESPONSIVE,
      },
      update: {},
      create: {
        name: SettingName.EMAIL_QUALITY_MIN_MAILS_FOR_UNRESPONSIVE,
        value: 1,
        settingRestriction: { minValue: 1, maxValue: 100 },
      },
    }),
    prisma.setting.upsert({
      where: {
        name: SettingName.NEWSLETTER_TRACK_OPENS,
      },
      update: {},
      create: {
        name: SettingName.NEWSLETTER_TRACK_OPENS,
        value: true,
        settingRestriction: { allowedValues: { boolChoice: true } },
      },
    }),
    prisma.setting.upsert({
      where: {
        name: SettingName.NEWSLETTER_TRACK_CLICKS,
      },
      update: {},
      create: {
        name: SettingName.NEWSLETTER_TRACK_CLICKS,
        value: true,
        settingRestriction: { allowedValues: { boolChoice: true } },
      },
    }),
    prisma.setting.upsert({
      where: {
        name: SettingName.EMAIL_QUALITY_EVIDENCE_WARN_AFTER_DAYS,
      },
      update: {},
      create: {
        name: SettingName.EMAIL_QUALITY_EVIDENCE_WARN_AFTER_DAYS,
        value: 14,
        settingRestriction: { minValue: 1, maxValue: 365 },
      },
    }),
    prisma.setting.upsert({
      where: {
        name: SettingName.PAYMENT_METHOD_CHANGE_EXPIRY_DAYS,
      },
      update: {},
      create: {
        name: SettingName.PAYMENT_METHOD_CHANGE_EXPIRY_DAYS,
        value: 14,
        settingRestriction: { minValue: 1, maxValue: 90 },
      },
    }),

    prisma.setting.upsert({
      where: {
        name: SettingName.NEWSLETTER_DOUBLE_OPT_IN,
      },
      update: {},
      create: {
        name: SettingName.NEWSLETTER_DOUBLE_OPT_IN,
        value: false,
        settingRestriction: { allowedValues: { boolChoice: true } },
      },
    }),

    prisma.setting.upsert({
      where: {
        name: SettingName.NEWSLETTER_TRACK_OPENS,
      },
      update: {},
      create: {
        name: SettingName.NEWSLETTER_TRACK_OPENS,
        value: true,
        settingRestriction: { allowedValues: { boolChoice: true } },
      },
    }),

    prisma.setting.upsert({
      where: {
        name: SettingName.NEWSLETTER_TRACK_CLICKS,
      },
      update: {},
      create: {
        name: SettingName.NEWSLETTER_TRACK_CLICKS,
        value: true,
        settingRestriction: { allowedValues: { boolChoice: true } },
      },
    }),

    prisma.settingAIProvider.upsert({
      where: {
        id: 'v0',
      },
      update: {},
      create: {
        id: 'v0',
        name: 'V0',
        type: 'V0',
      },
    }),

    prisma.settingAnalyticsProvider.upsert({
      where: {
        id: 'google-analytics',
      },
      update: {},
      create: {
        id: 'google-analytics',
        name: 'Google-Analytics',
        type: 'GOOGLE',
        credentials:
          'v1.joXbh+gkDHyDSWR8.xx9rJ27ZN9VWALNkm3ET0w==.Hl8G9f69NSAH5A==',
        property: '1',
        articlePrefix: '/a/',
        hotAndTrending: true,
      },
    }),

    // remove non-used settings
    prisma.setting.deleteMany({
      where: {
        name: 'invoiceReminderMaxTries',
      },
    }),
    prisma.setting.deleteMany({
      where: {
        name: 'invoiceFreqReminder',
      },
    }),
    prisma.setting.deleteMany({
      where: {
        name: 'headScript',
      },
    }),
    prisma.setting.deleteMany({
      where: {
        name: 'bodyScript',
      },
    }),
  ] as const;

const seedRoles = (prisma: PrismaClient) =>
  [
    prisma.userRole.upsert({
      where: {
        id: 'admin',
      },
      update: {},
      create: {
        id: 'admin',
        systemRole: true,
        name: 'Admin',
        description: 'Administrator Role',
        permissionIDs: [],
      },
    }),
    prisma.userRole.upsert({
      where: {
        id: 'editor',
      },
      update: {},
      create: {
        id: 'editor',
        systemRole: true,
        name: 'Editor',
        description: 'Editor Role',
        permissionIDs: [],
      },
    }),
    prisma.userRole.upsert({
      where: {
        id: 'peer',
      },
      update: {},
      create: {
        id: 'peer',
        systemRole: true,
        name: 'Peer',
        description: 'Peer Role',
        permissionIDs: [],
      },
    }),
  ] as const;

const DEFAULT_PAYMENT_PROVIDERS = [
  PaymentProviderType.PAYREXX,
  PaymentProviderType.PAYREXX_SUBSCRIPTION,
  PaymentProviderType.STRIPE,
  PaymentProviderType.STRIPE_CHECKOUT,
  PaymentProviderType.MOLLIE,
  PaymentProviderType.BEXIO,
  PaymentProviderType.NO_CHARGE,
] as const;

const PROVIDER_IDS: Record<PaymentProviderType, string> = {
  [PaymentProviderType.PAYREXX]: 'payrexx',
  [PaymentProviderType.PAYREXX_SUBSCRIPTION]: 'payrexx-subscription',
  [PaymentProviderType.STRIPE]: 'stripe',
  [PaymentProviderType.STRIPE_CHECKOUT]: 'stripe-checkout',
  [PaymentProviderType.MOLLIE]: 'mollie',
  [PaymentProviderType.BEXIO]: 'bexio',
  [PaymentProviderType.NO_CHARGE]: 'no-charge',
  [PaymentProviderType.SIMULATED]: 'simulated',
};

export async function seedProviders(prisma: PrismaClient) {
  const existing = await Promise.all([
    prisma.settingPaymentProvider.count(),
    prisma.settingMailProvider.count(),
    prisma.settingChallengeProvider.count(),
    prisma.settingTrackingPixel.count(),
    prisma.settingSyncProvider.count(),
  ]);

  if (existing.some(count => count > 0)) {
    return;
  }

  await prisma.settingPaymentProvider.createMany({
    data: DEFAULT_PAYMENT_PROVIDERS.map(type => ({
      id: PROVIDER_IDS[type],
      name: PROVIDER_IDS[type],
      type,
    })),
  });

  await prisma.settingMailProvider.create({
    data: { id: 'smtp', name: 'SMTP', type: MailProviderType.SMTP },
  });

  await prisma.settingChallengeProvider.create({
    data: {
      id: 'turnstile',
      name: 'Cloudflare Turnstile',
      type: ChallengeProviderType.TURNSTILE,
    },
  });

  await prisma.settingTrackingPixel.create({
    data: {
      id: 'prolitteris',
      name: 'ProLitteris',
      type: TrackingPixelProviderType.prolitteris,
    },
  });

  await prisma.settingSyncProvider.create({
    data: {
      id: 'mailchimp-sync',
      name: 'Mailchimp',
      type: SyncProviderType.MAILCHIMP,
    },
  });
}

export async function seed(prisma: PrismaClient) {
  const result = await prisma.$transaction([
    ...seedRoles(prisma),
    ...seedSettings(prisma),
  ] as const);

  await seedProviders(prisma);

  return result;
}
