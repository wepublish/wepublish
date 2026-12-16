import { SettingName } from '@wepublish/editor/api';
import { formView, type FormViewConfig } from '@wepublish/form/editor';

import { settingsSchema } from './settings.schema';

type SettingsFeatures = {
  printExport: boolean;
  newsletterLists: boolean;
  newsletterSmtp: boolean;
};

const settingsOptions = ({
  printExport,
  newsletterLists,
  newsletterSmtp,
}: SettingsFeatures): FormViewConfig<typeof settingsSchema, 'cards'> & {
  layout: 'cards';
} => ({
  layout: 'cards',
  sections: [
    {
      title: 'settingList.articlePage',
      span: 'full',
      fields: [
        {
          group: [
            SettingName.NewArticlePeering,
            SettingName.ShowPendingWhenNotPublished,
          ],
        },
        SettingName.NewArticlePaywall,
      ],
    },
    {
      title: 'settingList.commentsAndPolls',
      fields: [
        {
          group: [
            SettingName.AllowGuestCommenting,
            SettingName.AllowGuestCommentRating,
            SettingName.AllowCommentEditing,
            SettingName.AllowGuestPollVoting,
          ],
        },
        SettingName.CommentCharLimit,
      ],
    },
    {
      title: 'settingList.login',
      fields: [
        SettingName.SessionTtlDays,
        SettingName.SendLoginJwtExpiresMin,
        SettingName.ResetPasswordJwtExpiresMin,
        SettingName.LoginCodeEnabled,
        [SettingName.LoginCodeMaxUses, SettingName.LoginCodeValidDays],
        SettingName.LoginCodeSecondFactor,
        SettingName.PlaceholderEmailPatterns,
      ],
    },
    {
      title: 'settingList.subscriptionPlans',
      span: 'full',
      fields: [
        SettingName.SubscriptionUpgradeBillsFullDifference,
        [
          SettingName.SubscriptionExtendWindowDays,
          SettingName.PaymentMethodChangeExpiryDays,
        ],
      ],
    },
    {
      title: 'settingList.peering',
      fields: [SettingName.PeeringTimeoutMs],
    },
    {
      title: 'settingList.emailQuality',
      fields: [
        SettingName.EmailQualityUnresponsiveAfterDays,
        SettingName.EmailQualityMinMailsForUnresponsive,
        SettingName.EmailQualityEvidenceWarnAfterDays,
      ],
    },
    {
      title: 'settingList.newsletter',
      hidden: !newsletterLists,
      fields: [SettingName.NewsletterDoubleOptIn],
    },
    {
      title: 'settingList.newsletterSending',
      hidden: !newsletterSmtp,
      fields: [
        {
          group: [
            SettingName.NewsletterTrackOpens,
            SettingName.NewsletterTrackClicks,
          ],
        },
      ],
    },
    {
      title: 'settingList.printIssues',
      span: 'full',
      hidden: !printExport,
      fields: [
        [SettingName.PrintIssuesPerYear, SettingName.PrintIssueCounting],
        [SettingName.PrintIssueNumbering, SettingName.PrintIssueLabelFormat],
        SettingName.PrintBexioKinds,
        SettingName.PrintExportDefaults,
      ],
    },
    {
      title: 'settingList.publicApi',
      description: 'settingList.publicApiInfo',
      collapsible: 'closed',
      fields: [
        {
          group: [
            SettingName.MakeNewSubscribersApiPublic,
            SettingName.MakeActiveSubscribersApiPublic,
            SettingName.MakeRenewingSubscribersApiPublic,
            SettingName.MakeNewDeactivationsApiPublic,
            SettingName.MakeExpectedRevenueApiPublic,
            SettingName.MakeRevenueApiPublic,
          ],
        },
      ],
    },
  ],
  fields: {
    [SettingName.SubscriptionExtendWindowDays]: {
      props: { unit: 'form.units.days' },
    },
    [SettingName.PaymentMethodChangeExpiryDays]: {
      props: { unit: 'form.units.days' },
    },
    [SettingName.SessionTtlDays]: { props: { unit: 'form.units.days' } },
    [SettingName.SendLoginJwtExpiresMin]: {
      props: { unit: 'form.units.minutes' },
    },
    [SettingName.ResetPasswordJwtExpiresMin]: {
      props: { unit: 'form.units.minutes' },
    },
    [SettingName.LoginCodeMaxUses]: {
      props: { unit: 'settingList.loginCodeUses' },
    },
    [SettingName.LoginCodeValidDays]: { props: { unit: 'form.units.days' } },
    [SettingName.PeeringTimeoutMs]: {
      props: { unit: 'form.units.milliseconds' },
    },
    [SettingName.EmailQualityUnresponsiveAfterDays]: {
      props: { unit: 'form.units.days' },
    },
    [SettingName.EmailQualityEvidenceWarnAfterDays]: {
      props: { unit: 'form.units.days' },
    },
  },
});

const buildView = (features: SettingsFeatures) =>
  formView(settingsSchema, settingsOptions(features));

const viewKey = ({
  printExport,
  newsletterLists,
  newsletterSmtp,
}: SettingsFeatures) => `${printExport}-${newsletterLists}-${newsletterSmtp}`;

const NO_FEATURES = {
  printExport: false,
  newsletterLists: false,
  newsletterSmtp: false,
};

const plainView = buildView(NO_FEATURES);

// Every combination of features is built once, at module level: a form view
// is a stable value, and a new one per render would reset the form.
const settingsViews = new Map([[viewKey(NO_FEATURES), plainView]]);

for (const printExport of [false, true]) {
  for (const newsletterLists of [false, true]) {
    for (const newsletterSmtp of [false, true]) {
      const features = { printExport, newsletterLists, newsletterSmtp };

      if (!settingsViews.has(viewKey(features))) {
        settingsViews.set(viewKey(features), buildView(features));
      }
    }
  }
}

export const settingsViewFor = (features: SettingsFeatures) =>
  settingsViews.get(viewKey(features)) ?? plainView;
