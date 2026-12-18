import { SettingName } from '@wepublish/editor/api';
import { formView, type FormViewConfig } from '@wepublish/form/editor';

import { settingsSchema } from './settings.schema';

const LOGIN_CODE_SETTINGS = [
  SettingName.LoginCodeEnabled,
  SettingName.LoginCodeMaxUses,
  SettingName.LoginCodeValidDays,
  SettingName.LoginCodeSecondFactor,
] as const;

type SettingsFeatures = {
  printExport: boolean;
  /** Without it the medium has no login codes to switch on or tune. */
  loginCode: boolean;
};

const settingsOptions = ({
  printExport,
  loginCode,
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
        ...(loginCode ?
          ([
            SettingName.LoginCodeEnabled,
            [SettingName.LoginCodeMaxUses, SettingName.LoginCodeValidDays],
            SettingName.LoginCodeSecondFactor,
          ] as const)
        : []),
        SettingName.PlaceholderEmailPatterns,
      ],
      // Still part of the form, so every setting has its place; not shown.
      covers: loginCode ? [] : LOGIN_CODE_SETTINGS,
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

const viewFor = (features: SettingsFeatures) =>
  formView(settingsSchema, settingsOptions(features));

// One view per combination, built once: a form keeps the view it started with.
const settingsViews = [false, true].map(printExport =>
  [false, true].map(loginCode => viewFor({ printExport, loginCode }))
);

export const settingsViewFor = ({ printExport, loginCode }: SettingsFeatures) =>
  settingsViews[Number(printExport)][Number(loginCode)];
