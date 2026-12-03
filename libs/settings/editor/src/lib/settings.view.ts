import { SettingName } from '@wepublish/editor/api';
import { formView, type FormViewConfig } from '@wepublish/form/editor';

import { settingsSchema } from './settings.schema';

const settingsOptions = (
  printExport: boolean
): FormViewConfig<typeof settingsSchema, 'cards'> & { layout: 'cards' } => ({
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
      title: 'settingList.feeds',
      fields: [SettingName.FeedPaywalledContent],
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

export const settingsView = formView(settingsSchema, settingsOptions(false));

export const settingsViewWithPrintExport = formView(
  settingsSchema,
  settingsOptions(true)
);
