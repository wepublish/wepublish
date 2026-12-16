/**
 * What never leaves the API through /mcp, whatever the user may see in the
 * editor. Applied to `get_schema`, queries and mutations alike by removing it
 * from the schema those are checked against (`filterSchema`).
 *
 * A new field, argument or input field whose name looks like a credential
 * fails `schema-filter.spec.ts` until it is listed here or, if it is harmless,
 * explained there.
 */

/** Types that carry a credential; every field returning one goes too. */
export const DENIED_TYPES: ReadonlySet<string> = new Set([
  // session tokens
  'SessionWithToken',
  'SessionWithTokenWithoutUser',
  // API, peering and external app keys
  'CreatedApiToken',
  'TokenWithSecret',
  'ExternalAppToken',
  // the 2FA secret and its otpauth uri
  'TotpSetup',
  // a token that signs in as someone else
  'WebsiteImpersonation',
  'UserLoginCodeIssue',
  // integration settings: usernames, client ids and webhook urls are half a
  // credential (Mailchimp, Payrexx, Bexio, Stripe, Mollie, Pingen, Gotenberg,
  // ProLitteris, captcha, analytics service accounts, AI keys)
  'SettingProvider',
  'SettingAIProvider',
  'SettingAnalyticsProvider',
  'SettingChallengeProvider',
  'SettingLetterProvider',
  'SettingMailProvider',
  'SettingPaymentProvider',
  'SettingPdfRenderer',
  'SettingSyncProvider',
  'SettingTrackingPixelProvider',
  'MailchimpAudienceWebhook',
]);

/** Single fields, as `Type.field`. */
export const DENIED_FIELDS: ReadonlySet<string> = new Set([
  'Peer.token',
  'PaywallBypass.token',
  'Payment.intentSecret',
  'StartedSubscriptionPaymentMethodChange.intentSecret',
  // a redeemable voucher is worth money to whoever holds the code
  'GiftCode.code',
  // takes a peering token as an argument
  'Query.remotePeerProfile',

  // signing in, passwords, 2FA and keys
  'Mutation.createSession',
  'Mutation.createSessionWithJWT',
  'Mutation.createSessionWithLoginCode',
  'Mutation.createSessionWithWepublishLogin',
  'Mutation.createJWTForWebsiteLogin',
  'Mutation.sendJWTLogin',
  'Mutation.sendWebsiteLogin',
  'Mutation.reissueUserLoginCode',
  'Mutation.sendPasswordResetEmail',
  'Mutation.resetPassword',
  'Mutation.resetPasswordWithToken',
  'Mutation.updatePassword',
  'Mutation.registerMember',
  'Mutation.confirmEmailChange',
  'Mutation.generateTotpSetup',
  'Mutation.enableTotp',
  'Mutation.resetUserTotp',
  'Mutation.revokeActiveSession',
  'Mutation.impersonateUser',
  'Mutation.createWebsiteImpersonation',
  'Mutation.createApiToken',
  'Mutation.revokeApiToken',
  'Mutation.createToken',
  'Mutation.deleteToken',
  'Mutation.createExternalAppToken',
  'Mutation.createCollabTicket',
  'Query.collabRoomKey',
  'Mutation.createPeer',
  'Mutation.updatePeer',

  // Not a secret that leaves, but one the caller chooses and that stays good
  // after the MCP client is revoked: a password, an account without 2FA, an
  // account moved to another address (then reset by mail), a paywall token.
  'Mutation.createUser',
  'Mutation.updateUser',
  'Mutation.requestEmailChange',
  'Mutation.createPaywall',
  'Mutation.updatePaywall',

  // /mcp must not manage its own clients or approve its own connections
  'Query.mcpClients',
  'Query.mcpServerInfo',
  'Query.mcpAuthorizationRequest',
  'Mutation.createMcpClient',
  'Mutation.revokeMcpClient',
  'Mutation.approveMcpAuthorization',
]);
