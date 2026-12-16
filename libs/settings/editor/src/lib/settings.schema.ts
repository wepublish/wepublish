import {
  LoginCodeSecondFactor,
  SettingName,
  type SettingsListQuery,
} from '@wepublish/editor/api';
import {
  crossField,
  formFields,
  type FormDefaultValues,
} from '@wepublish/form/editor';
import { DEFAULT_PRINT_EXPORT_OPTIONS } from '@wepublish/ui/editor';
import {
  DEFAULT_ISSUE_NUMBERING,
  type LabelFormatError,
  validateLabelFormat,
} from '@wepublish/utils';
import { z } from 'zod/v4';

const settingsFields = z.object({
  [SettingName.NewArticlePeering]: z.boolean().meta({
    label: 'settingList.newArticlePeering',
    description: 'settingList.warnings.newArticlePeering',
  }),
  [SettingName.ShowPendingWhenNotPublished]: z.boolean().meta({
    label: 'settingList.showPendingWhenNotPublished',
    description: 'settingList.warnings.showPendingWhenNotPublished',
  }),
  [SettingName.NewArticlePaywall]: formFields.paywall().nullish().meta({
    label: 'settingList.newArticlePaywall',
    description: 'settingList.warnings.newArticlePaywall',
  }),
  [SettingName.AllowGuestCommenting]: z.boolean().meta({
    label: 'settingList.guestCommenting',
    description: 'settingList.warnings.guestCommenting',
  }),
  [SettingName.AllowGuestCommentRating]: z.boolean().meta({
    label: 'settingList.allowGuestCommentRating',
    description: 'settingList.warnings.guestCommentRating',
  }),
  [SettingName.AllowCommentEditing]: z.boolean().meta({
    label: 'settingList.allowCommentEditing',
    description: 'settingList.info.allowCommentEditing',
  }),
  [SettingName.AllowGuestPollVoting]: z.boolean().meta({
    label: 'settingList.guestPollVote',
    description: 'settingList.warnings.guestPollVote',
  }),
  [SettingName.CommentCharLimit]: z.int().min(0).max(10000).meta({
    label: 'settingList.commentCharLimit',
    description: 'settingList.info.commentCharLimit',
  }),
  [SettingName.SubscriptionUpgradeBillsFullDifference]: z.boolean().meta({
    label: 'settingList.subscriptionUpgradeModel',
    description: 'settingList.warnings.subscriptionUpgradeModel',
  }),
  [SettingName.SubscriptionExtendWindowDays]: z.int().min(0).max(366).meta({
    label: 'settingList.subscriptionExtendWindowDays',
    description: 'settingList.info.subscriptionExtendWindowDays',
  }),
  [SettingName.PaymentMethodChangeExpiryDays]: z.int().min(1).max(90).meta({
    label: 'settingList.paymentMethodChangeExpiryDays',
    description: 'settingList.info.paymentMethodChangeExpiryDays',
  }),
  [SettingName.MakeNewSubscribersApiPublic]: z.boolean().meta({
    label: 'settingList.newSubscriptionsApiPublic',
    description: 'settingList.info.newSubscriptionsApiPublic',
  }),
  [SettingName.MakeActiveSubscribersApiPublic]: z.boolean().meta({
    label: 'settingList.activeSubscriptionsApiPublic',
    description: 'settingList.info.activeSubscriptionsApiPublic',
  }),
  [SettingName.MakeRenewingSubscribersApiPublic]: z.boolean().meta({
    label: 'settingList.renewingSubscriptionsApiPublic',
    description: 'settingList.info.renewingSubscriptionsApiPublic',
  }),
  [SettingName.MakeNewDeactivationsApiPublic]: z.boolean().meta({
    label: 'settingList.newDeactivationsApiPublic',
    description: 'settingList.info.newDeactivationsApiPublic',
  }),
  [SettingName.MakeExpectedRevenueApiPublic]: z.boolean().meta({
    label: 'settingList.expectedRevenueApiPublic',
    description: 'settingList.info.expectedRevenueApiPublic',
  }),
  [SettingName.MakeRevenueApiPublic]: z.boolean().meta({
    label: 'settingList.revenueApiPublic',
    description: 'settingList.info.revenueApiPublic',
  }),
  [SettingName.SessionTtlDays]: z.int().min(1).max(365).meta({
    label: 'settingList.sessionTtlDays',
    description: 'settingList.warnings.sessionTtlDays',
  }),
  [SettingName.SendLoginJwtExpiresMin]: z.int().min(1).max(10080).meta({
    label: 'settingList.loginMinutes',
    description: 'settingList.info.loginMinutes',
  }),
  [SettingName.ResetPasswordJwtExpiresMin]: z.int().min(10).max(10080).meta({
    label: 'settingList.passwordToken',
    description: 'settingList.info.passwordToken',
  }),
  [SettingName.LoginCodeEnabled]: z.boolean().meta({
    label: 'settingList.loginCodeEnabled',
    description: 'settingList.warnings.loginCodeEnabled',
  }),
  [SettingName.LoginCodeMaxUses]: z.int().min(1).max(100).meta({
    label: 'settingList.loginCodeMaxUses',
    description: 'settingList.warnings.loginCodeMaxUses',
  }),
  [SettingName.LoginCodeValidDays]: z.int().min(1).max(365).meta({
    label: 'settingList.loginCodeValidDays',
    description: 'settingList.warnings.loginCodeValidDays',
  }),
  [SettingName.LoginCodeSecondFactor]: z.enum(LoginCodeSecondFactor).meta({
    label: 'settingList.loginCodeSecondFactor',
    description: 'settingList.warnings.loginCodeSecondFactor',
    optionLabelPrefix: 'settingList.loginCodeSecondFactorOptions.',
  }),
  [SettingName.PlaceholderEmailPatterns]: z.string().max(1000).meta({
    label: 'settingList.placeholderEmailPatterns',
    description: 'settingList.warnings.placeholderEmailPatterns',
  }),
  [SettingName.PeeringTimeoutMs]: z.int().min(1000).max(10000).meta({
    label: 'settingList.peerToken',
    description: 'settingList.info.peerToken',
  }),
  [SettingName.EmailQualityUnresponsiveAfterDays]: z
    .int()
    .min(1)
    .max(3650)
    .meta({
      label: 'settingList.emailQualityUnresponsiveAfterDays',
      description: 'settingList.warnings.emailQualityUnresponsiveAfterDays',
    }),
  [SettingName.EmailQualityMinMailsForUnresponsive]: z
    .int()
    .min(1)
    .max(100)
    .meta({
      label: 'settingList.emailQualityMinMailsForUnresponsive',
      description: 'settingList.warnings.emailQualityMinMailsForUnresponsive',
    }),
  [SettingName.EmailQualityEvidenceWarnAfterDays]: z
    .int()
    .min(1)
    .max(3650)
    .meta({
      label: 'settingList.emailQualityEvidenceWarnAfterDays',
      description: 'settingList.warnings.emailQualityEvidenceWarnAfterDays',
    }),
  [SettingName.NewsletterDoubleOptIn]: z.boolean().meta({
    label: 'settingList.newsletterDoubleOptIn',
    description: 'settingList.warnings.newsletterDoubleOptIn',
  }),
  [SettingName.NewsletterTrackOpens]: z.boolean().meta({
    label: 'settingList.newsletterTrackOpens',
    description: 'settingList.info.newsletterTrackOpens',
  }),
  [SettingName.NewsletterTrackClicks]: z.boolean().meta({
    label: 'settingList.newsletterTrackClicks',
    description: 'settingList.info.newsletterTrackClicks',
  }),
  [SettingName.PrintIssuesPerYear]: z.int().min(0).max(52).meta({
    label: 'settingList.printIssuesPerYear',
    description: 'settingList.info.printIssuesPerYear',
  }),
  [SettingName.PrintIssueCounting]: z.enum(['perPeriod', 'perCopy']).meta({
    label: 'settingList.printIssueCounting',
    description: 'settingList.info.printIssueCounting',
    optionLabelPrefix: 'settingList.printIssueCountingChoice.',
  }),
  [SettingName.PrintIssueNumbering]: z.enum(['perYear', 'continuous']).meta({
    label: 'settingList.printIssueNumbering',
    description: 'settingList.info.printIssueNumbering',
    optionLabelPrefix: 'settingList.printIssueNumberingChoice.',
  }),
  [SettingName.PrintIssueLabelFormat]: z.string().meta({
    label: 'settingList.printIssueLabelFormat',
    description: 'settingList.info.printIssueLabelFormat',
  }),
  [SettingName.PrintBexioKinds]: z.unknown().meta({
    label: 'settingList.printBexioKinds',
    description: 'settingList.info.printBexioKinds',
  }),
  [SettingName.PrintExportDefaults]: z.unknown().meta({
    label: 'settingList.printExportDefaults',
    description: 'settingList.info.printExportDefaults',
  }),
});

const labelFormatRule = (
  schema: typeof settingsFields,
  error: LabelFormatError
) =>
  crossField(
    schema,
    [SettingName.PrintIssueLabelFormat, SettingName.PrintIssueNumbering],
    values =>
      validateLabelFormat(
        values[SettingName.PrintIssueLabelFormat],
        values[SettingName.PrintIssueNumbering]
      )[0] !== error,
    {
      path: [SettingName.PrintIssueLabelFormat],
      error: `settingList.printIssueLabelFormatError.${error}`,
    }
  );

export const settingsSchema = (
  ['unknownPlaceholder', 'noNumber', 'noYear', 'tooLong'] as const
).reduce(labelFormatRule, settingsFields);

const defaults = {
  [SettingName.EmailQualityUnresponsiveAfterDays]: 180,
  [SettingName.EmailQualityMinMailsForUnresponsive]: 1,
  [SettingName.EmailQualityEvidenceWarnAfterDays]: 14,
  [SettingName.PrintIssuesPerYear]: 0,
  [SettingName.PrintIssueCounting]: 'perPeriod',
  [SettingName.PrintIssueNumbering]: DEFAULT_ISSUE_NUMBERING.counting,
  [SettingName.PrintIssueLabelFormat]: DEFAULT_ISSUE_NUMBERING.format,
  [SettingName.PrintBexioKinds]: [],
  [SettingName.PrintExportDefaults]: DEFAULT_PRINT_EXPORT_OPTIONS,
  [SettingName.LoginCodeEnabled]: false,
  [SettingName.LoginCodeMaxUses]: 5,
  [SettingName.LoginCodeValidDays]: 90,
  [SettingName.LoginCodeSecondFactor]: LoginCodeSecondFactor.None,
  [SettingName.PlaceholderEmailPatterns]: '',
  [SettingName.NewsletterDoubleOptIn]: false,
  // The API measures when no row was ever written.
  [SettingName.NewsletterTrackOpens]: true,
  [SettingName.NewsletterTrackClicks]: true,
} as const;

export const fromSettings = ({
  settings,
}: SettingsListQuery): FormDefaultValues<typeof settingsSchema> => {
  const values = Object.fromEntries(
    settings.map(({ name, value }) => [name, value])
  ) as FormDefaultValues<typeof settingsSchema>;

  return {
    ...defaults,
    ...values,
    [SettingName.NewArticlePaywall]:
      values[SettingName.NewArticlePaywall] || null,
  };
};
