export type Setting<T = unknown> = {
  id: string;
  name: SettingName;
  value: T | null;
  settingRestriction?: SettingRestriction;
};

export enum SettingName {
  NEW_ARTICLE_PAYWALL = 'newArticlePaywall',
  NEW_ARTICLE_PEERING = 'newArticlePeering',

  ALLOW_GUEST_COMMENTING = 'allowGuestCommenting',
  ALLOW_GUEST_COMMENT_RATING = 'allowGuestCommentRating',
  ALLOW_GUEST_POLL_VOTING = 'allowGuestPollVoting',
  SEND_LOGIN_JWT_EXPIRES_MIN = 'sendLoginJwtExpiresMin',
  RESET_PASSWORD_JWT_EXPIRES_MIN = 'resetPasswordJwtExpiresMin',
  LOGIN_CODE_ENABLED = 'loginCodeEnabled',
  LOGIN_CODE_MAX_USES = 'loginCodeMaxUses',
  LOGIN_CODE_VALID_DAYS = 'loginCodeValidDays',
  LOGIN_CODE_SECOND_FACTOR = 'loginCodeSecondFactor',
  PLACEHOLDER_EMAIL_PATTERNS = 'placeholderEmailPatterns',
  PEERING_TIMEOUT_MS = 'peeringTimeoutInMs',
  SESSION_TTL_DAYS = 'sessionTtlDays',
  MAIL_PROVIDER_NAME = 'mailProviderName',

  MAKE_NEW_SUBSCRIBERS_API_PUBLIC = 'makeNewSubscribersApiPublic',
  MAKE_ACTIVE_SUBSCRIBERS_API_PUBLIC = 'makeActiveSubscribersApiPublic',
  MAKE_RENEWING_SUBSCRIBERS_API_PUBLIC = 'makeRenewingSubscribersApiPublic',
  MAKE_NEW_DEACTIVATIONS_API_PUBLIC = 'makeNewDeactivationsApiPublic',

  MAKE_EXPECTED_REVENUE_API_PUBLIC = 'makeExpectedRevenueApiPublic',
  MAKE_REVENUE_API_PUBLIC = 'makeRevenueApiPublic',
  COMMENT_CHAR_LIMIT = 'commentCharLimit',

  ALLOW_COMMENT_EDITING = 'allowCommentEditing',

  SHOW_PENDING_WHEN_NOT_PUBLISHED = 'showPendingWhenNotPublished',

  SUBSCRIPTION_UPGRADE_BILLS_FULL_DIFFERENCE = 'subscriptionUpgradeBillsFullDifference',

  EMAIL_QUALITY_UNRESPONSIVE_AFTER_DAYS = 'emailQualityUnresponsiveAfterDays',
  EMAIL_QUALITY_MIN_MAILS_FOR_UNRESPONSIVE = 'emailQualityMinMailsForUnresponsive',
  EMAIL_QUALITY_EVIDENCE_WARN_AFTER_DAYS = 'emailQualityEvidenceWarnAfterDays',
  SUBSCRIPTION_EXTEND_WINDOW_DAYS = 'subscriptionExtendWindowDays',
  PAYMENT_METHOD_CHANGE_EXPIRY_DAYS = 'paymentMethodChangeExpiryDays',
  PRINT_ISSUES_PER_YEAR = 'printIssuesPerYear',
  PRINT_ISSUE_NUMBERING = 'printIssueNumbering',
  PRINT_ISSUE_LABEL_FORMAT = 'printIssueLabelFormat',
  PRINT_ISSUE_COUNTING = 'printIssueCounting',
  PRINT_EXPORT_DEFAULTS = 'printExportDefaults',
  PRINT_BEXIO_KINDS = 'printBexioKinds',
  NEWSLETTER_DOUBLE_OPT_IN = 'newsletterDoubleOptIn',
  NEWSLETTER_TRACK_OPENS = 'newsletterTrackOpens',
  NEWSLETTER_TRACK_CLICKS = 'newsletterTrackClicks',
}

export type CreateSettingArgs<T> = Omit<Setting<T>, 'id'>;

export type UpdateSettingArgs<T = unknown> = {
  name: SettingName;
  value: T;
};

export interface SettingRestriction {
  maxValue?: number;
  minValue?: number;
  inputLength?: number;
  allowedValues?: AllowedSettingVals;
}

export type AllowedSettingVals = {
  stringChoice?: string[];
  boolChoice?: boolean;
};

export type OptionalSetting = Setting | null;
