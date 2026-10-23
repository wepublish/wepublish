export type Permission = {
  id: string;
  description: string;
  deprecated: boolean;
};

export const CanGetCrowdfunding: Permission = {
  id: 'CAN_GET_CROWDFUNDING',
  description: 'Allows to get crowdfunding',
  deprecated: false,
};

export const CanGetCrowdfundings: Permission = {
  id: 'CAN_GET_CROWDFUNDINGS',
  description: 'Allows to get crowdfundings',
  deprecated: false,
};

export const CanCreateCrowdfunding: Permission = {
  id: 'CAN_CREATE_CROWDFUNDING',
  description: 'Allows to create crowdfunding',
  deprecated: false,
};

export const CanUpdateCrowdfunding: Permission = {
  id: 'CAN_UPDATE_CROWDFUNDING',
  description: 'Allows to update crowdfunding',
  deprecated: false,
};

export const CanDeleteCrowdfunding: Permission = {
  id: 'CAN_DELETE_CROWDFUNDING',
  description: 'Allows to delete crowdfunding',
  deprecated: false,
};

export const CanGetNavigation: Permission = {
  id: 'CAN_GET_NAVIGATION',
  description: 'Allows to get navigation',
  deprecated: false,
};

export const CanGetNavigations: Permission = {
  id: 'CAN_GET_NAVIGATIONS',
  description: 'Allows to get all navigations',
  deprecated: false,
};

export const CanCreateNavigation: Permission = {
  id: 'CAN_CREATE_NAVIGATION',
  description: 'Allows to create navigation',
  deprecated: false,
};

export const CanDeleteNavigation: Permission = {
  id: 'CAN_DELETE_NAVIGATION',
  description: 'Allows to delete navigations',
  deprecated: false,
};

export const CanGetBanner: Permission = {
  id: 'CAN_GET_BANNER',
  description: 'Allows to get banner',
  deprecated: false,
};

export const CanGetBanners: Permission = {
  id: 'CAN_GET_BANNERS',
  description: 'Allows to get all banners',
  deprecated: false,
};

export const CanCreateBanner: Permission = {
  id: 'CAN_CREATE_BANNER',
  description: 'Allows to create banner',
  deprecated: false,
};

export const CanUpdateBanner: Permission = {
  id: 'CAN_UPDATE_BANNER',
  description: 'Allows to update banner',
  deprecated: false,
};

export const CanDeleteBanner: Permission = {
  id: 'CAN_DELETE_BANNER',
  description: 'Allows to delete banners',
  deprecated: false,
};

export const CanCreateAuthor: Permission = {
  id: 'CAN_CREATE_AUTHOR',
  description: 'Allows to create authors',
  deprecated: false,
};

export const CanGetAuthor: Permission = {
  id: 'CAN_GET_AUTHOR',
  description: 'Allows to get author',
  deprecated: false,
};

export const CanGetAuthors: Permission = {
  id: 'CAN_GET_AUTHORS',
  description: 'Allows to get all authors',
  deprecated: false,
};

export const CanDeleteAuthor: Permission = {
  id: 'CAN_DELETE_AUTHOR',
  description: 'Allows to delete a single author',
  deprecated: false,
};

export const CanCreateImage: Permission = {
  id: 'CAN_CREATE_IMAGE',
  description: 'Allows to create images',
  deprecated: false,
};

export const CanGetImage: Permission = {
  id: 'CAN_GET_IMAGE',
  description: 'Allows to get image',
  deprecated: false,
};

export const CanGetImages: Permission = {
  id: 'CAN_GET_IMAGES',
  description: 'Allows to get all images',
  deprecated: false,
};

export const CanDeleteImage: Permission = {
  id: 'CAN_DELETE_IMAGE',
  description: 'Allows to delete images',
  deprecated: false,
};

export const CanCreateDocument: Permission = {
  id: 'CAN_CREATE_DOCUMENT',
  description: 'Allows to create documents',
  deprecated: false,
};

export const CanGetDocument: Permission = {
  id: 'CAN_GET_DOCUMENT',
  description: 'Allows to get document',
  deprecated: false,
};

export const CanGetDocuments: Permission = {
  id: 'CAN_GET_DOCUMENTS',
  description: 'Allows to get all documents',
  deprecated: false,
};

export const CanDeleteDocument: Permission = {
  id: 'CAN_DELETE_DOCUMENT',
  description: 'Allows to delete documents',
  deprecated: false,
};

export const CanCreateApiToken: Permission = {
  id: 'CAN_CREATE_API_TOKEN',
  description: 'Allows to create api tokens',
  deprecated: false,
};

export const CanGetApiTokens: Permission = {
  id: 'CAN_GET_API_TOKENS',
  description: 'Allows to get your own api tokens',
  deprecated: false,
};

export const CanGetAllApiTokens: Permission = {
  id: 'CAN_GET_ALL_API_TOKENS',
  description: 'Allows to get the api tokens of every user',
  deprecated: false,
};

export const CanRevokeApiToken: Permission = {
  id: 'CAN_REVOKE_API_TOKEN',
  description: 'Allows to revoke your own api tokens',
  deprecated: false,
};

export const CanRevokeAllApiTokens: Permission = {
  id: 'CAN_REVOKE_ALL_API_TOKENS',
  description: 'Allows to revoke the api tokens of every user',
  deprecated: false,
};

export const CanCreateVideo: Permission = {
  id: 'CAN_CREATE_VIDEO',
  description: 'Allows to create videos',
  deprecated: false,
};

export const CanGetVideo: Permission = {
  id: 'CAN_GET_VIDEO',
  description: 'Allows to get video',
  deprecated: false,
};

export const CanGetVideos: Permission = {
  id: 'CAN_GET_VIDEOS',
  description: 'Allows to get all videos',
  deprecated: false,
};

export const CanDeleteVideo: Permission = {
  id: 'CAN_DELETE_VIDEO',
  description: 'Allows to delete videos',
  deprecated: false,
};

export const CanCreateAudio: Permission = {
  id: 'CAN_CREATE_AUDIO',
  description: 'Allows to create audios',
  deprecated: false,
};

export const CanGetAudio: Permission = {
  id: 'CAN_GET_AUDIO',
  description: 'Allows to get audio',
  deprecated: false,
};

export const CanGetAudios: Permission = {
  id: 'CAN_GET_AUDIOS',
  description: 'Allows to get all audios',
  deprecated: false,
};

export const CanDeleteAudio: Permission = {
  id: 'CAN_DELETE_AUDIO',
  description: 'Allows to delete audios',
  deprecated: false,
};

export const CanCreateArticle: Permission = {
  id: 'CAN_CREATE_ARTICLE',
  description: 'Allows to create articles',
  deprecated: false,
};

export const CanGetArticle: Permission = {
  id: 'CAN_GET_ARTICLE',
  description: 'Allows to get article',
  deprecated: false,
};

export const CanGetSharedArticle: Permission = {
  id: 'CAN_GET_SHARED_ARTICLE',
  description: 'Allows to get shared article',
  deprecated: false,
};

export const CanGetArticles: Permission = {
  id: 'CAN_GET_ARTICLES',
  description: 'Allows to get all articles',
  deprecated: false,
};

export const CanGetSharedArticles: Permission = {
  id: 'CAN_GET_SHARED_ARTICLES',
  description: 'Allows to get shared articles',
  deprecated: false,
};

export const CanGetPeerArticle: Permission = {
  id: 'CAN_GET_PEER_ARTICLE',
  description: 'Allows to get peer article',
  deprecated: false,
};

export const CanGetPeerArticles: Permission = {
  id: 'CAN_GET_PEER_ARTICLES',
  description: 'Allows to get all peer articles',
  deprecated: false,
};

export const CanPublishArticle: Permission = {
  id: 'CAN_PUBLISH_ARTICLE',
  description: 'Allows to publish articles',
  deprecated: false,
};

export const CanDeleteArticle: Permission = {
  id: 'CAN_DELETE_ARTICLE',
  description: 'Allows to delete articles',
  deprecated: false,
};

export const CanCreateApprovedComment: Permission = {
  id: 'CAN_CREATE_APPROVED_COMMENT',
  description: 'Allows to leave comment without pending approval',
  deprecated: false,
};

export const CanTakeActionOnComment: Permission = {
  id: 'CAN_TAKE_COMMENT_ACTION',
  description: 'Allows to take an action on comment',
  deprecated: false,
};

export const CanGetComments: Permission = {
  id: 'CAN_GET_COMMENTS',
  description: 'Allows to get all comments',
  deprecated: false,
};

export const CanUpdateComments: Permission = {
  id: 'CAN_UPDATE_COMMENTS',
  description: 'Allows to update a comment',
  deprecated: false,
};

export const CanDeleteComments: Permission = {
  id: 'CAN_DELETE_COMMENTS',
  description: 'Allows to delete comments',
  deprecated: false,
};

export const CanCreatePage: Permission = {
  id: 'CAN_CREATE_PAGE',
  description: 'Allows to create Pages',
  deprecated: false,
};

export const CanGetPage: Permission = {
  id: 'CAN_GET_PAGE',
  description: 'Allows to get Page',
  deprecated: false,
};

export const CanGetPages: Permission = {
  id: 'CAN_GET_PAGES',
  description: 'Allows to get all Pages',
  deprecated: false,
};

export const CanPublishPage: Permission = {
  id: 'CAN_PUBLISH_PAGE',
  description: 'Allows to publish Pages',
  deprecated: false,
};

export const CanDeletePage: Permission = {
  id: 'CAN_DELETE_PAGE',
  description: 'Allows to delete Pages',
  deprecated: false,
};

export const CanUpdatePeerProfile: Permission = {
  id: 'CAN_UPDATE_PEER_PROFILE',
  description: 'Allows to update peer profile',
  deprecated: false,
};

export const CanGetPeerProfile: Permission = {
  id: 'CAN_GET_PEER_PROFILE',
  description: 'Allows to get peer profile',
  deprecated: false,
};

export const CanCreatePeer: Permission = {
  id: 'CAN_CREATE_PEER',
  description: 'Allows to create peers',
  deprecated: false,
};

export const CanGetPeer: Permission = {
  id: 'CAN_GET_PEER',
  description: 'Allows to get peer',
  deprecated: false,
};

export const CanGetPeers: Permission = {
  id: 'CAN_GET_PEERS',
  description: 'Allows to get all peers',
  deprecated: false,
};

export const CanDeletePeer: Permission = {
  id: 'CAN_DELETE_PEER',
  description: 'Allows to delete peers',
  deprecated: false,
};

export const CanCreateToken: Permission = {
  id: 'CAN_CREATE_TOKEN',
  description: 'Allows to create tokens',
  deprecated: false,
};

export const CanGetTokens: Permission = {
  id: 'CAN_GET_TOKENS',
  description: 'Allows to get all tokens',
  deprecated: false,
};

export const CanDeleteToken: Permission = {
  id: 'CAN_DELETE_TOKEN',
  description: 'Allows to delete tokens',
  deprecated: false,
};

export const CanCreateUser: Permission = {
  id: 'CAN_CREATE_USER',
  description: 'Allows to create an user',
  deprecated: false,
};

export const CanResetUserPassword: Permission = {
  id: 'CAN_RESET_USER_PASSWORD',
  description: 'Allows to reset the password of an user',
  deprecated: false,
};

export const CanGetUser: Permission = {
  id: 'CAN_GET_USER',
  description: 'Allows to get an user',
  deprecated: false,
};

export const CanGetUsers: Permission = {
  id: 'CAN_GET_USERS',
  description: 'Allows to get all users',
  deprecated: false,
};

export const CanDeleteUser: Permission = {
  id: 'CAN_DELETE_USER',
  description: 'Allows to delete users',
  deprecated: false,
};

export const CanCreateUserRole: Permission = {
  id: 'CAN_CREATE_USER_ROLE',
  description: 'Allows to create an user role',
  deprecated: false,
};

export const CanGetUserRole: Permission = {
  id: 'CAN_GET_USER_ROLE',
  description: 'Allows to get an user role',
  deprecated: false,
};

export const CanGetUserRoles: Permission = {
  id: 'CAN_GET_USER_ROLES',
  description: 'Allows to get all user roles',
  deprecated: false,
};

export const CanDeleteUserRole: Permission = {
  id: 'CAN_DELETE_USER_ROLE',
  description: 'Allows to delete user role',
  deprecated: false,
};

export const CanGetPermission: Permission = {
  id: 'CAN_GET_PERMISSION',
  description: 'Allows to get a permission',
  deprecated: false,
};

export const CanGetPermissions: Permission = {
  id: 'CAN_GET_PERMISSIONS',
  description: 'Allows to get all permissions',
  deprecated: false,
};

export const CanCreateMemberPlan: Permission = {
  id: 'CAN_CREATE_MEMBER_PLAN',
  description: 'Allows to create a member plan',
  deprecated: false,
};

export const CanGetMemberPlan: Permission = {
  id: 'CAN_GET_MEMBER_PLAN',
  description: 'Allows to get a member plan',
  deprecated: false,
};

export const CanGetMemberPlans: Permission = {
  id: 'CAN_GET_MEMBER_PLANS',
  description: 'Allows to get all member plans',
  deprecated: false,
};

export const CanDeleteMemberPlan: Permission = {
  id: 'CAN_DELETE_MEMBER_PLAN',
  description: 'Allows to delete member plan',
  deprecated: false,
};

export const CanCreatePaymentMethod: Permission = {
  id: 'CAN_CREATE_PAYMENT_METHOD',
  description: 'Allows to create a payment method',
  deprecated: false,
};

export const CanGetPaymentMethod: Permission = {
  id: 'CAN_GET_PAYMENT_METHOD',
  description: 'Allows to get a payment method',
  deprecated: false,
};

export const CanGetPaymentMethods: Permission = {
  id: 'CAN_GET_PAYMENT_METHODS',
  description: 'Allows to get all payment methods',
  deprecated: false,
};

export const CanDeletePaymentMethod: Permission = {
  id: 'CAN_DELETE_PAYMENT_METHOD',
  description: 'Allows to delete payment method',
  deprecated: false,
};

export const CanCreateInvoice: Permission = {
  id: 'CAN_CREATE_INVOICE',
  description: 'Allows to create an invoice',
  deprecated: false,
};

export const CanGetInvoice: Permission = {
  id: 'CAN_GET_INVOICE',
  description: 'Allows to get an invoice',
  deprecated: false,
};

export const CanGetInvoices: Permission = {
  id: 'CAN_GET_INVOICES',
  description: 'Allows to get all invoices',
  deprecated: false,
};

export const CanDeleteInvoice: Permission = {
  id: 'CAN_DELETE_INVOICE',
  description: 'Allows to delete invoice',
  deprecated: false,
};

export const CanCreatePayment: Permission = {
  id: 'CAN_CREATE_PAYMENT',
  description: 'Allows to create a payment',
  deprecated: false,
};

export const CanGetPayment: Permission = {
  id: 'CAN_GET_PAYMENT',
  description: 'Allows to get an payment',
  deprecated: false,
};

export const CanGetPayments: Permission = {
  id: 'CAN_GET_PAYMENTS',
  description: 'Allows to get all payments',
  deprecated: false,
};

export const CanGetPaymentProviders: Permission = {
  id: 'CAN_GET_PAYMENT_PROVIDERS',
  description: 'Allows to get all payment providers',
  deprecated: false,
};

export const CanSendJWTLogin: Permission = {
  id: 'CAN_SEND_JWT_LOGIN',
  description: 'Allows to send a JWT Login',
  deprecated: false,
};

export const CanLoginEditor: Permission = {
  id: 'CAN_LOGIN_EDITOR',
  description: 'Allows to login editor',
  deprecated: false,
};

export const CanCreateSubscription: Permission = {
  id: 'CAN_CREATE_SUBSCRIPTION',
  description: 'Allows to create a subscription',
  deprecated: false,
};

export const CanGetSubscription: Permission = {
  id: 'CAN_GET_SUBSCRIPTION',
  description: 'Allows to get a subscription',
  deprecated: false,
};

export const CanGetSubscriptions: Permission = {
  id: 'CAN_GET_SUBSCRIPTIONS',
  description: 'Allows to get all subscriptions',
  deprecated: false,
};

export const CanGetActiveSubscriberFirstNames: Permission = {
  id: 'CAN_GET_ACTIVE_SUBSCRIBER_FIRST_NAMES',
  description:
    'Allows to get the first name and creation date of every active subscription, and nothing else about it',
  deprecated: false,
};

export const CanDeleteSubscription: Permission = {
  id: 'CAN_DELETE_SUBSCRIPTION',
  description: 'Allows to delete a subscription',
  deprecated: false,
};

export const CanCancelSubscription: Permission = {
  id: 'CAN_DELETE_SUBSCRIPTION',
  description: 'Allows to delete a subscription',
  deprecated: false,
};

export const CanGetGoodie: Permission = {
  id: 'CAN_GET_GOODIE',
  description: 'Allows to get a goodie',
  deprecated: false,
};

export const CanCreateGoodie: Permission = {
  id: 'CAN_CREATE_GOODIE',
  description: 'Allows to create a goodie',
  deprecated: false,
};

export const CanUpdateGoodie: Permission = {
  id: 'CAN_UPDATE_GOODIE',
  description: 'Allows to update a goodie',
  deprecated: false,
};

export const CanDeleteGoodie: Permission = {
  id: 'CAN_DELETE_GOODIE',
  description: 'Allows to delete a goodie',
  deprecated: false,
};

export const CanGetDiscountCode: Permission = {
  id: 'CAN_GET_DISCOUNTCODE',
  description: 'Allows to get a discountCode',
  deprecated: false,
};

export const CanCreateDiscountCode: Permission = {
  id: 'CAN_CREATE_DISCOUNTCODE',
  description: 'Allows to create a discountCode',
  deprecated: false,
};

export const CanUpdateDiscountCode: Permission = {
  id: 'CAN_UPDATE_DISCOUNTCODE',
  description: 'Allows to update a discountCode',
  deprecated: false,
};

export const CanDeleteDiscountCode: Permission = {
  id: 'CAN_DELETE_DISCOUNTCODE',
  description: 'Allows to delete a discountCode',
  deprecated: false,
};

export const CanGetGiftCodes: Permission = {
  id: 'CAN_GET_GIFT_CODES',
  description: 'Allows to get gift codes and gift code offers',
  deprecated: false,
};

export const CanUpdateGiftCodes: Permission = {
  id: 'CAN_UPDATE_GIFT_CODES',
  description:
    'Allows to create and update gift code offers and to cancel gift codes',
  deprecated: false,
};

export const CanDeleteGiftCodes: Permission = {
  id: 'CAN_DELETE_GIFT_CODES',
  description: 'Allows to delete gift code offers',
  deprecated: false,
};

export const CanGetSettings: Permission = {
  id: 'CAN_GET_SETTINGS',
  description: 'Allows to get all settings',
  deprecated: false,
};

export const CanGetAuditLogs: Permission = {
  id: 'CAN_GET_AUDIT_LOGS',
  description: 'Allows to read the audit log',
  deprecated: false,
};

export const CanUpdateSettings: Permission = {
  id: 'CAN_UPDATE_SETTINGS',
  description: 'Allows to update settings',
  deprecated: false,
};

export const CanGetCommentRatingSystem: Permission = {
  id: 'CAN_GET_COMMENT_RATING_SYSTEM',
  description: 'Allows to get a comment rating system',
  deprecated: false,
};

export const CanCreateCommentRatingSystem: Permission = {
  id: 'CAN_CREATE_COMMENT_RATING_SYSTEM',
  description: 'Allows to create a comment rating system',
  deprecated: false,
};

export const CanUpdateCommentRatingSystem: Permission = {
  id: 'CAN_UPDATE_COMMENT_RATING_SYSTEM',
  description: 'Allows to update a comment rating system',
  deprecated: false,
};

export const CanDeleteCommentRatingSystem: Permission = {
  id: 'CAN_DELETE_COMMENT_RATING_SYSTEM',
  description: 'Allows to delete a comment rating system',
  deprecated: false,
};

export const CanCreateTag: Permission = {
  id: 'CAN_CREATE_TAG',
  description: 'Allows to create a tag',
  deprecated: false,
};

export const CanUpdateTag: Permission = {
  id: 'CAN_UPDATE_TAG',
  description: 'Allows to update a tag',
  deprecated: false,
};

export const CanGetTags: Permission = {
  id: 'CAN_GET_TAGS',
  description: 'Allows to get all tags',
  deprecated: false,
};

export const CanDeleteTag: Permission = {
  id: 'CAN_DELETE_TAG',
  description: 'Allows to delete a tag',
  deprecated: false,
};

export const CanGetPoll: Permission = {
  id: 'CAN_GET_POLL',
  description: 'Allows to get a poll',
  deprecated: false,
};

export const CanCreatePoll: Permission = {
  id: 'CAN_CREATE_POLL',
  description: 'Allows to create a poll',
  deprecated: false,
};

export const CanUpdatePoll: Permission = {
  id: 'CAN_UPDATE_POLL',
  description: 'Allows to update a poll',
  deprecated: false,
};

export const CanDeletePoll: Permission = {
  id: 'CAN_DELETE_POLL',
  description: 'Allows to delete a poll',
  deprecated: false,
};

export const CanGetPollVote: Permission = {
  id: 'CAN_GET_POLL_VOTE',
  description: 'Allows to get a poll vote',
  deprecated: false,
};

export const CanDeletePollVote: Permission = {
  id: 'CAN_DELETE_POLL_VOTE',
  description: 'Allows to delete a poll vote',
  deprecated: false,
};

export const CanGetEvent: Permission = {
  id: 'CAN_GET_EVENT',
  description: 'Allows to get an event',
  deprecated: false,
};

export const CanCreateEvent: Permission = {
  id: 'CAN_CREATE_EVENT',
  description: 'Allows to create an event',
  deprecated: false,
};

export const CanUpdateEvent: Permission = {
  id: 'CAN_UPDATE_EVENT',
  description: 'Allows to update an event',
  deprecated: false,
};

export const CanDeleteEvent: Permission = {
  id: 'CAN_DELETE_EVENT',
  description: 'Allows to delete an event',
  deprecated: false,
};

export const CanGetEvents: Permission = {
  id: 'CAN_GET_EVENTS',
  description: 'Allows to get events',
  deprecated: false,
};

export const CanPublishEvent: Permission = {
  id: 'CAN_PUBLISH_EVENT',
  description: 'Allows to publish events without validation',
  deprecated: false,
};

export const CanGetOtherOrganizationEvents: Permission = {
  id: 'CAN_GET_OTHER_ORGANIZATION_EVENTS',
  description: 'Allows to get events of organizations you are not a member of',
  deprecated: false,
};

export const CanUpdateOtherOrganizationEvents: Permission = {
  id: 'CAN_UPDATE_OTHER_ORGANIZATION_EVENTS',
  description:
    'Allows to update and validate events of organizations you are not a member of',
  deprecated: false,
};

export const CanDeleteOtherOrganizationEvents: Permission = {
  id: 'CAN_DELETE_OTHER_ORGANIZATION_EVENTS',
  description:
    'Allows to delete events of organizations you are not a member of',
  deprecated: false,
};

export const CanCreateOrganization: Permission = {
  id: 'CAN_CREATE_ORGANIZATION',
  description: 'Allows to create an organization',
  deprecated: false,
};

export const CanUpdateOrganization: Permission = {
  id: 'CAN_UPDATE_ORGANIZATION',
  description: 'Allows to update organizations you are a member of',
  deprecated: false,
};

export const CanDeleteOrganization: Permission = {
  id: 'CAN_DELETE_ORGANIZATION',
  description: 'Allows to delete organizations you are a member of',
  deprecated: false,
};

export const CanUpdateOtherOrganizations: Permission = {
  id: 'CAN_UPDATE_OTHER_ORGANIZATIONS',
  description:
    'Allows to update any organization, its members, partner and enabled state',
  deprecated: false,
};

export const CanGetOtherOrganizations: Permission = {
  id: 'CAN_GET_OTHER_ORGANIZATIONS',
  description:
    'Allows to get the private data and members of organizations you are not a member of',
  deprecated: false,
};

export const CanGetConsent: Permission = {
  id: 'CAN_GET_CONSENT',
  description: 'Allows to get a consent',
  deprecated: false,
};

export const CanCreateConsent: Permission = {
  id: 'CAN_CREATE_CONSENT',
  description: 'Allows to create a consent',
  deprecated: false,
};

export const CanUpdateConsent: Permission = {
  id: 'CAN_UPDATE_CONSENT',
  description: 'Allows to update a consent',
  deprecated: false,
};

export const CanDeleteConsent: Permission = {
  id: 'CAN_DELETE_CONSENT',
  description: 'Allows to delete a consent',
  deprecated: false,
};

export const CanGetUserConsent: Permission = {
  id: 'CAN_GET_USER_CONSENT',
  description: 'Allows to get a consent',
  deprecated: false,
};

export const CanCreateUserConsent: Permission = {
  id: 'CAN_CREATE_USER_CONSENT',
  description: 'Allows to create a consent',
  deprecated: false,
};

export const CanUpdateUserConsent: Permission = {
  id: 'CAN_UPDATE_USER_CONSENT',
  description: 'Allows to update a consent',
  deprecated: false,
};

export const CanDeleteUserConsent: Permission = {
  id: 'CAN_DELETE_USER_CONSENT',
  description: 'Allows to delete a consent',
  deprecated: false,
};

/**
 * Subscription Settings
 */
export const CanGetSubscriptionFlows: Permission = {
  id: 'CAN_GET_SUBSCRIPTION_FLOWS',
  description: 'Allows to get subscription flows.',
  deprecated: false,
};

export const CanUpdateSubscriptionFlow: Permission = {
  id: 'CAN_UPDATE_SUBSCRIPTION_FLOW',
  description: 'Allows to update subscription flow.',
  deprecated: false,
};

export const CanCreateSubscriptionFlow: Permission = {
  id: 'CAN_CREATE_SUBSCRIPTION_FLOW',
  description: 'Allows to create a new subscription flow.',
  deprecated: false,
};

export const CanDeleteSubscriptionFlow: Permission = {
  id: 'CAN_DELETE_SUBSCRIPTION_FLOW',
  description: 'Allows to delete a subscription flow.',
  deprecated: false,
};

/**
 * Preview
 */
export const CanPreview: Permission = {
  id: 'CAN_PREVIEW',
  description: 'Allows to get a preview of articles, pages, comments etc.',
  deprecated: false,
};

/**
 * Mail templates
 */
export const CanGetMailTemplates: Permission = {
  id: 'CAN_GET_MAIL-TEMPLATES',
  description: 'Allows to get mail templates.',
  deprecated: false,
};

export const CanCreateMailTemplates: Permission = {
  id: 'CAN_CREATE_MAIL-TEMPLATES',
  description: 'Allows to create mail templates.',
  deprecated: false,
};

export const CanUpdateMailTemplates: Permission = {
  id: 'CAN_UPDATE_MAIL-TEMPLATES',
  description: 'Allows to update mail templates.',
  deprecated: false,
};

export const CanDeleteMailTemplates: Permission = {
  id: 'CAN_DELETE_MAIL-TEMPLATES',
  description: 'Allows to delete mail templates.',
  deprecated: false,
};

export const CanSendTestMailTemplates: Permission = {
  id: 'CAN_SEND_TEST_MAIL-TEMPLATES',
  description: 'Allows to send test mails from a mail template.',
  deprecated: false,
};

export const CanSendMailTemplates: Permission = {
  id: 'CAN_SEND_MAIL-TEMPLATES',
  description:
    'Allows to manually send a mail template to a user or an audience of subscribers.',
  deprecated: false,
};

export const CanGetMailLogs: Permission = {
  id: 'CAN_GET_MAIL-LOGS',
  description: 'Allows to view sent mails and mail send jobs.',
  deprecated: false,
};

export const CanManageUserDeliveryMode: Permission = {
  id: 'CAN_MANAGE_USER-DELIVERY-MODE',
  description:
    'Allows to switch users between mailed and printed subscription mails, singly or by audience, and to confirm suggestions.',
  deprecated: false,
};

/**
 * System mails
 */
export const CanGetSystemMails: Permission = {
  id: 'CAN_GET_SYSTEM_MAILS',
  description: 'Allows to get system mail list.',
  deprecated: false,
};

export const CanUpdateSystemMails: Permission = {
  id: 'CAN_UPDATE_SYSTEM_MAILS',
  description: 'Allows user to edit and save a system mail.',
  deprecated: false,
};

export const CanTestSystemMails: Permission = {
  id: 'CAN_TEST_SYSTEM_MAILS',
  description: 'Allows user to test a system mail.',
  deprecated: false,
};

/**
 * Periodic Job
 */
export const CanGetPeriodicJobLog: Permission = {
  id: 'CAN_GET_PERIODIC_JOB_LOG',
  description: 'Allows to get the periodic job log',
  deprecated: false,
};

export const CanRetryPeriodicJob: Permission = {
  id: 'CAN_RETRY_PERIODIC_JOB',
  description:
    'Allows to retry a failed periodic job and catch up the runs up to today',
  deprecated: false,
};

/**
 * Block Styles
 */
export const CanCreateBlockStyle: Permission = {
  id: 'CAN_CREATE_BLOCK_STYLE',
  description: 'Allows to create a block style',
  deprecated: false,
};

export const CanUpdateBlockStyle: Permission = {
  id: 'CAN_UPDATE_BLOCK_STYLE',
  description: 'Allows to update a block style',
  deprecated: false,
};

export const CanDeleteBlockStyle: Permission = {
  id: 'CAN_DELETE_BLOCK_STYLE',
  description: 'Allows to delete a block style',
  deprecated: false,
};

export const CanGetAudienceStats: Permission = {
  id: 'CAN_GET_AUDIENCE_STATS',
  description: 'Allows reading statistics about the audience.',
  deprecated: false,
};

/**
 * Block Templates
 */

export const CanCreateBlockTemplate: Permission = {
  id: 'CAN_CREATE_BLOCK_TEMPLATE',
  description: 'Allows to create a block template',
  deprecated: false,
};

export const CanUpdateBlockTemplate: Permission = {
  id: 'CAN_UPDATE_BLOCK_TEMPLATE',
  description: 'Allows to update a block template',
  deprecated: false,
};

export const CanDeleteBlockTemplate: Permission = {
  id: 'CAN_DELETE_BLOCK_TEMPLATE',
  description: 'Allows to delete a block template',
  deprecated: false,
};

export const CanGetNewsletterCampaigns: Permission = {
  id: 'CAN_GET_NEWSLETTER_CAMPAIGNS',
  description: 'Allows to get newsletter campaigns',
  deprecated: false,
};

export const CanCreateNewsletterCampaign: Permission = {
  id: 'CAN_CREATE_NEWSLETTER_CAMPAIGN',
  description: 'Allows to create a newsletter campaign',
  deprecated: false,
};

export const CanUpdateNewsletterCampaign: Permission = {
  id: 'CAN_UPDATE_NEWSLETTER_CAMPAIGN',
  description: 'Allows to update a newsletter campaign',
  deprecated: false,
};

export const CanDeleteNewsletterCampaign: Permission = {
  id: 'CAN_DELETE_NEWSLETTER_CAMPAIGN',
  description: 'Allows to delete a newsletter campaign',
  deprecated: false,
};

export const CanPublishNewsletterCampaign: Permission = {
  id: 'CAN_PUBLISH_NEWSLETTER_CAMPAIGN',
  description: 'Allows to push a newsletter campaign into a Mailchimp draft',
  deprecated: false,
};

/**
 * Article Templates
 */

export const CanCreateArticleTemplate: Permission = {
  id: 'CAN_CREATE_ARTICLE_TEMPLATE',
  description: 'Allows to create an article template',
  deprecated: false,
};

export const CanUpdateArticleTemplate: Permission = {
  id: 'CAN_UPDATE_ARTICLE_TEMPLATE',
  description: 'Allows to update an article template',
  deprecated: false,
};

export const CanDeleteArticleTemplate: Permission = {
  id: 'CAN_DELETE_ARTICLE_TEMPLATE',
  description: 'Allows to delete an article template',
  deprecated: false,
};

/**
 * Page Templates
 */

export const CanCreatePageTemplate: Permission = {
  id: 'CAN_CREATE_PAGE_TEMPLATE',
  description: 'Allows to create a page template',
  deprecated: false,
};

export const CanUpdatePageTemplate: Permission = {
  id: 'CAN_UPDATE_PAGE_TEMPLATE',
  description: 'Allows to update a page template',
  deprecated: false,
};

export const CanDeletePageTemplate: Permission = {
  id: 'CAN_DELETE_PAGE_TEMPLATE',
  description: 'Allows to delete a page template',
  deprecated: false,
};

/**
 * Paywall
 */
export const CanCreatePaywall: Permission = {
  id: 'CAN_CREATE_PAYWALL',
  description: 'Allows to create a paywall',
  deprecated: false,
};

export const CanUpdatePaywall: Permission = {
  id: 'CAN_UPDATE_PAYWALL',
  description: 'Allows to update a paywall',
  deprecated: false,
};

export const CanDeletePaywall: Permission = {
  id: 'CAN_DELETE_PAYWALL',
  description: 'Allows to delete a paywall',
  deprecated: false,
};

/**
 * AI Settings
 */
export const CanGetAISettings: Permission = {
  id: 'CAN_GET_AI_SETTINGS',
  description: 'Allows to get AI provider settings',
  deprecated: false,
};

export const CanCreateAISettings: Permission = {
  id: 'CAN_CREATE_AI_SETTINGS',
  description: 'Allows to create AI provider settings',
  deprecated: false,
};

export const CanUpdateAISettings: Permission = {
  id: 'CAN_UPDATE_AI_SETTINGS',
  description: 'Allows to update AI provider settings',
  deprecated: false,
};

export const CanDeleteAISettings: Permission = {
  id: 'CAN_DELETE_AI_SETTINGS',
  description: 'Allows to delete AI provider settings',
  deprecated: false,
};

/**
 * External Apps
 */
export const CanCreateExternalApp: Permission = {
  id: 'CAN_CREATE_EXTERNAL_APP',
  description: 'Allows to create external app',
  deprecated: false,
};

export const CanUpdateExternalApp: Permission = {
  id: 'CAN_UPDATE_EXTERNAL_APP',
  description: 'Allows to update external app',
  deprecated: false,
};

export const CanDeleteExternalApp: Permission = {
  id: 'CAN_DELETE_EXTERNAL_APP',
  description: 'Allows to delete external app',
  deprecated: false,
};

/**
 * Challenge Provider Settings
 */
export const CanGetChallengeProviderSettings: Permission = {
  id: 'CAN_GET_CHALLENGE_PROVIDER_SETTINGS',
  description: 'Allows to get challenge provider settings',
  deprecated: false,
};

export const CanCreateChallengeProviderSettings: Permission = {
  id: 'CAN_CREATE_CHALLENGE_PROVIDER_SETTINGS',
  description: 'Allows to create challenge provider settings',
  deprecated: false,
};

export const CanUpdateChallengeProviderSettings: Permission = {
  id: 'CAN_UPDATE_CHALLENGE_PROVIDER_SETTINGS',
  description: 'Allows to update challenge provider settings',
  deprecated: false,
};

export const CanDeleteChallengeProviderSettings: Permission = {
  id: 'CAN_DELETE_CHALLENGE_PROVIDER_SETTINGS',
  description: 'Allows to delete challenge provider settings',
  deprecated: false,
};

/**
 * Payment Provider Settings
 */
export const CanGetPaymentProviderSettings: Permission = {
  id: 'CAN_GET_PAYMENT_PROVIDER_SETTINGS',
  description: 'Allows to get payment provider settings',
  deprecated: false,
};

export const CanCreatePaymentProviderSettings: Permission = {
  id: 'CAN_CREATE_PAYMENT_PROVIDER_SETTINGS',
  description: 'Allows to create payment provider settings',
  deprecated: false,
};

export const CanUpdatePaymentProviderSettings: Permission = {
  id: 'CAN_UPDATE_PAYMENT_PROVIDER_SETTINGS',
  description: 'Allows to update payment provider settings',
  deprecated: false,
};

export const CanDeletePaymentProviderSettings: Permission = {
  id: 'CAN_DELETE_PAYMENT_PROVIDER_SETTINGS',
  description: 'Allows to delete payment provider settings',
  deprecated: false,
};

export const CanReloadProviders: Permission = {
  id: 'CAN_RELOAD_PROVIDERS',
  description:
    'Allows to apply integration changes to the running API without a restart',
  deprecated: false,
};

/**
 * Tracking Pixel Settings
 */
export const CanGetTrackingPixelSettings: Permission = {
  id: 'CAN_GET_TRACKING_PIXEL_SETTINGS',
  description: 'Allows to get tracking pixel settings',
  deprecated: false,
};

export const CanCreateTrackingPixelSettings: Permission = {
  id: 'CAN_CREATE_TRACKING_PIXEL_SETTINGS',
  description: 'Allows to create tracking pixel settings',
  deprecated: false,
};

export const CanUpdateTrackingPixelSettings: Permission = {
  id: 'CAN_UPDATE_TRACKING_PIXEL_SETTINGS',
  description: 'Allows to update tracking pixel settings',
  deprecated: false,
};

export const CanDeleteTrackingPixelSettings: Permission = {
  id: 'CAN_DELETE_TRACKING_PIXEL_SETTINGS',
  description: 'Allows to delete tracking pixel settings',
  deprecated: false,
};

/**
 * Mail Provider Settings
 */
export const CanGetMailProviderSettings: Permission = {
  id: 'CAN_GET_MAIL_PROVIDER_SETTINGS',
  description: 'Allows to get mail provider settings',
  deprecated: false,
};

export const CanCreateMailProviderSettings: Permission = {
  id: 'CAN_CREATE_MAIL_PROVIDER_SETTINGS',
  description: 'Allows to create mail provider settings',
  deprecated: false,
};

export const CanUpdateMailProviderSettings: Permission = {
  id: 'CAN_UPDATE_MAIL_PROVIDER_SETTINGS',
  description: 'Allows to update mail provider settings',
  deprecated: false,
};

export const CanDeleteMailProviderSettings: Permission = {
  id: 'CAN_DELETE_MAIL_PROVIDER_SETTINGS',
  description: 'Allows to delete mail provider settings',
  deprecated: false,
};

/**
 * Letter Provider Settings
 */
export const CanGetLetterProviderSettings: Permission = {
  id: 'CAN_GET_LETTER_PROVIDER_SETTINGS',
  description: 'Allows to get letter provider settings',
  deprecated: false,
};

export const CanCreateLetterProviderSettings: Permission = {
  id: 'CAN_CREATE_LETTER_PROVIDER_SETTINGS',
  description: 'Allows to create letter provider settings',
  deprecated: false,
};

export const CanUpdateLetterProviderSettings: Permission = {
  id: 'CAN_UPDATE_LETTER_PROVIDER_SETTINGS',
  description: 'Allows to update letter provider settings',
  deprecated: false,
};

export const CanDeleteLetterProviderSettings: Permission = {
  id: 'CAN_DELETE_LETTER_PROVIDER_SETTINGS',
  description: 'Allows to delete letter provider settings',
  deprecated: false,
};

/**
 * PDF Renderer Settings
 */
export const CanGetPdfRendererSettings: Permission = {
  id: 'CAN_GET_PDF_RENDERER_SETTINGS',
  description: 'Allows to get pdf renderer settings',
  deprecated: false,
};

export const CanCreatePdfRendererSettings: Permission = {
  id: 'CAN_CREATE_PDF_RENDERER_SETTINGS',
  description: 'Allows to create pdf renderer settings',
  deprecated: false,
};

export const CanUpdatePdfRendererSettings: Permission = {
  id: 'CAN_UPDATE_PDF_RENDERER_SETTINGS',
  description: 'Allows to update pdf renderer settings',
  deprecated: false,
};

export const CanDeletePdfRendererSettings: Permission = {
  id: 'CAN_DELETE_PDF_RENDERER_SETTINGS',
  description: 'Allows to delete pdf renderer settings',
  deprecated: false,
};

/**
 * Analytics Provider Settings Permissions
 */
export const CanGetAnalyticsProviderSettings: Permission = {
  id: 'CAN_GET_ANALYTICS_PROVIDER_SETTINGS',
  description: 'Allows to get analytics provider settings',
  deprecated: false,
};

export const CanCreateAnalyticsProviderSettings: Permission = {
  id: 'CAN_CREATE_ANALYTICS_PROVIDER_SETTINGS',
  description: 'Allows to create analytics provider settings',
  deprecated: false,
};

export const CanUpdateAnalyticsProviderSettings: Permission = {
  id: 'CAN_UPDATE_ANALYTICS_PROVIDER_SETTINGS',
  description: 'Allows to update analytics provider settings',
  deprecated: false,
};

export const CanDeleteAnalyticsProviderSettings: Permission = {
  id: 'CAN_DELETE_ANALYTICS_PROVIDER_SETTINGS',
  description: 'Allows to delete analytics provider settings',
  deprecated: false,
};

/**
 * Two-Factor Authentication
 */
export const CanResetUserTotp: Permission = {
  id: 'CAN_RESET_USER_TOTP',
  description: 'Allows to reset the two-factor authentication of a user',
  deprecated: false,
};

/**
 * Mailchimp Sync Settings Permissions
 */
export const CanGetMailchimpSyncSettings: Permission = {
  id: 'CAN_GET_MAILCHIMP_SYNC_SETTINGS',
  description: 'Allows to get mailchimp sync settings',
  deprecated: false,
};

export const CanUpdateMailchimpSyncSettings: Permission = {
  id: 'CAN_UPDATE_MAILCHIMP_SYNC_SETTINGS',
  description: 'Allows to update mailchimp sync settings',
  deprecated: false,
};

export const CanDeleteMailchimpSyncSettings: Permission = {
  id: 'CAN_DELETE_MAILCHIMP_SYNC_SETTINGS',
  description: 'Allows to delete mailchimp sync settings',
  deprecated: false,
};

export const CanRunMailchimpSync: Permission = {
  id: 'CAN_RUN_MAILCHIMP_SYNC',
  description: 'Allows to manually trigger a mailchimp sync',
  deprecated: false,
};

/**
 * Print issues (print export)
 */

export const CanGetPrintIssues: Permission = {
  id: 'CAN_GET_PRINT_ISSUES',
  description: 'Allows to see print issues and their export summaries',
  deprecated: false,
};

export const CanCreatePrintIssue: Permission = {
  id: 'CAN_CREATE_PRINT_ISSUE',
  description: 'Allows to create and edit print issues',
  deprecated: false,
};

export const CanDeletePrintIssue: Permission = {
  id: 'CAN_DELETE_PRINT_ISSUE',
  description: 'Allows to delete print issues that were not exported yet',
  deprecated: false,
};

export const CanFinalizePrintIssue: Permission = {
  id: 'CAN_FINALIZE_PRINT_ISSUE',
  description:
    'Allows to finalize the export of a print issue and to add a Nachlieferung',
  deprecated: false,
};

/**
 * Website Settings
 */
export const CanGetWebsiteSettings: Permission = {
  id: 'CAN_GET_WEBSITE_SETTINGS',
  description: 'Allows to get the full website settings',
  deprecated: false,
};

export const CanUpdateWebsiteSettings: Permission = {
  id: 'CAN_UPDATE_WEBSITE_SETTINGS',
  description: 'Allows to update the website settings',
  deprecated: false,
};

export const AllPermissions = [
  CanGetCrowdfunding,
  CanGetCrowdfundings,
  CanCreateCrowdfunding,
  CanUpdateCrowdfunding,
  CanDeleteCrowdfunding,
  CanTakeActionOnComment,
  CanCreateNavigation,
  CanGetNavigation,
  CanGetNavigations,
  CanDeleteNavigation,
  CanGetBanner,
  CanGetBanners,
  CanCreateBanner,
  CanUpdateBanner,
  CanDeleteBanner,
  CanCreateAuthor,
  CanGetAuthor,
  CanGetAuthors,
  CanDeleteAuthor,
  CanCreateImage,
  CanGetImage,
  CanGetImages,
  CanDeleteImage,
  CanCreateDocument,
  CanGetDocument,
  CanGetDocuments,
  CanDeleteDocument,
  CanCreateApiToken,
  CanGetApiTokens,
  CanGetAllApiTokens,
  CanRevokeApiToken,
  CanRevokeAllApiTokens,
  CanCreateVideo,
  CanGetVideo,
  CanGetVideos,
  CanDeleteVideo,
  CanCreateAudio,
  CanGetAudio,
  CanGetAudios,
  CanDeleteAudio,
  CanCreateArticle,
  CanGetArticle,
  CanGetArticles,
  CanDeleteArticle,
  CanPublishArticle,
  CanGetPeerArticle,
  CanGetPeerArticles,
  CanCreatePage,
  CanGetPage,
  CanGetPages,
  CanDeletePage,
  CanPublishPage,
  CanPreview,
  CanUpdatePeerProfile,
  CanGetPeerProfile,
  CanCreatePeer,
  CanGetPeer,
  CanGetPeers,
  CanDeletePeer,
  CanCreateToken,
  CanDeleteToken,
  CanGetTokens,
  CanCreateUser,
  CanResetUserPassword,
  CanGetUser,
  CanGetUsers,
  CanDeleteUser,
  CanCreateUserRole,
  CanGetUserRole,
  CanGetUserRoles,
  CanDeleteUserRole,
  CanGetPermission,
  CanGetPermissions,
  CanGetComments,
  CanUpdateComments,
  CanDeleteComments,
  CanCreateMemberPlan,
  CanGetMemberPlan,
  CanGetMemberPlans,
  CanDeleteMemberPlan,
  CanCreatePaymentMethod,
  CanGetPaymentMethod,
  CanGetPaymentMethods,
  CanDeletePaymentMethod,
  CanCreateInvoice,
  CanGetInvoice,
  CanGetInvoices,
  CanDeleteInvoice,
  CanCreatePayment,
  CanGetPayment,
  CanGetPayments,
  CanGetPaymentProviders,
  CanSendJWTLogin,
  CanLoginEditor,
  CanCreateSubscription,
  CanGetSubscription,
  CanGetSubscriptions,
  CanGetActiveSubscriberFirstNames,
  CanDeleteSubscription,
  CanGetGoodie,
  CanCreateGoodie,
  CanUpdateGoodie,
  CanDeleteGoodie,
  CanGetDiscountCode,
  CanCreateDiscountCode,
  CanUpdateDiscountCode,
  CanDeleteDiscountCode,
  CanGetGiftCodes,
  CanUpdateGiftCodes,
  CanDeleteGiftCodes,
  CanGetSettings,
  CanUpdateSettings,
  CanGetCommentRatingSystem,
  CanCreateCommentRatingSystem,
  CanUpdateCommentRatingSystem,
  CanDeleteCommentRatingSystem,
  CanCreateTag,
  CanUpdateTag,
  CanGetTags,
  CanDeleteTag,
  CanGetPoll,
  CanUpdatePoll,
  CanDeletePoll,
  CanGetPollVote,
  CanDeletePollVote,
  CanCreatePoll,
  CanGetEvent,
  CanUpdateEvent,
  CanDeleteEvent,
  CanCreateConsent,
  CanUpdateConsent,
  CanDeleteConsent,
  CanCreateEvent,
  CanGetSubscriptionFlows,
  CanUpdateSubscriptionFlow,
  CanCreateSubscriptionFlow,
  CanDeleteSubscriptionFlow,
  CanGetMailTemplates,
  CanGetPeriodicJobLog,
  CanRetryPeriodicJob,
  CanCreateMailTemplates,
  CanUpdateMailTemplates,
  CanDeleteMailTemplates,
  CanSendTestMailTemplates,
  CanSendMailTemplates,
  CanGetMailLogs,
  CanManageUserDeliveryMode,
  CanGetSystemMails,
  CanUpdateSystemMails,
  CanTestSystemMails,
  CanCreateApprovedComment,
  CanCreateBlockStyle,
  CanUpdateBlockStyle,
  CanDeleteBlockStyle,
  CanCreateBlockTemplate,
  CanUpdateBlockTemplate,
  CanDeleteBlockTemplate,
  CanCreateArticleTemplate,
  CanUpdateArticleTemplate,
  CanDeleteArticleTemplate,
  CanCreatePageTemplate,
  CanUpdatePageTemplate,
  CanDeletePageTemplate,
  CanGetNewsletterCampaigns,
  CanCreateNewsletterCampaign,
  CanUpdateNewsletterCampaign,
  CanDeleteNewsletterCampaign,
  CanPublishNewsletterCampaign,
  CanCreatePaywall,
  CanUpdatePaywall,
  CanDeletePaywall,
  CanGetAudienceStats,
  CanGetAISettings,
  CanCreateAISettings,
  CanUpdateAISettings,
  CanDeleteAISettings,
  CanGetChallengeProviderSettings,
  CanCreateChallengeProviderSettings,
  CanUpdateChallengeProviderSettings,
  CanDeleteChallengeProviderSettings,
  CanGetPaymentProviderSettings,
  CanCreatePaymentProviderSettings,
  CanUpdatePaymentProviderSettings,
  CanDeletePaymentProviderSettings,
  CanReloadProviders,
  CanGetTrackingPixelSettings,
  CanCreateTrackingPixelSettings,
  CanUpdateTrackingPixelSettings,
  CanDeleteTrackingPixelSettings,
  CanGetMailProviderSettings,
  CanCreateMailProviderSettings,
  CanUpdateMailProviderSettings,
  CanDeleteMailProviderSettings,
  CanGetLetterProviderSettings,
  CanCreateLetterProviderSettings,
  CanUpdateLetterProviderSettings,
  CanDeleteLetterProviderSettings,
  CanGetPdfRendererSettings,
  CanCreatePdfRendererSettings,
  CanUpdatePdfRendererSettings,
  CanDeletePdfRendererSettings,
  CanCreateExternalApp,
  CanUpdateExternalApp,
  CanDeleteExternalApp,
  CanGetAnalyticsProviderSettings,
  CanCreateAnalyticsProviderSettings,
  CanUpdateAnalyticsProviderSettings,
  CanDeleteAnalyticsProviderSettings,
  CanResetUserTotp,
  CanGetMailchimpSyncSettings,
  CanUpdateMailchimpSyncSettings,
  CanDeleteMailchimpSyncSettings,
  CanRunMailchimpSync,
  CanGetPrintIssues,
  CanCreatePrintIssue,
  CanDeletePrintIssue,
  CanFinalizePrintIssue,
  CanGetWebsiteSettings,
  CanUpdateWebsiteSettings,
  CanGetAuditLogs,
  CanGetEvents,
  CanPublishEvent,
  CanGetOtherOrganizationEvents,
  CanUpdateOtherOrganizationEvents,
  CanDeleteOtherOrganizationEvents,
  CanCreateOrganization,
  CanUpdateOrganization,
  CanDeleteOrganization,
  CanUpdateOtherOrganizations,
  CanGetOtherOrganizations,
] as const;

export const EditorPermissions = [
  CanGetCrowdfunding,
  CanGetCrowdfundings,
  CanCreateCrowdfunding,
  CanUpdateCrowdfunding,
  CanDeleteCrowdfunding,
  CanGetComments,
  CanUpdateComments,
  CanTakeActionOnComment,
  CanCreateAuthor,
  CanGetAuthor,
  CanGetAuthors,
  CanGetBanner,
  CanGetBanners,
  CanCreateBanner,
  CanUpdateBanner,
  CanDeleteBanner,
  CanCreateImage,
  CanGetImage,
  CanGetImages,
  CanCreateDocument,
  CanGetDocument,
  CanGetDocuments,
  CanDeleteDocument,
  CanCreateApiToken,
  CanGetApiTokens,
  CanRevokeApiToken,
  CanCreateVideo,
  CanGetVideo,
  CanGetVideos,
  CanDeleteVideo,
  CanCreateAudio,
  CanGetAudio,
  CanGetAudios,
  CanDeleteAudio,
  CanCreateArticle,
  CanGetArticle,
  CanGetArticles,
  CanPublishArticle,
  CanCreatePage,
  CanGetPage,
  CanGetPages,
  CanPublishPage,
  CanGetPeer,
  CanGetPeers,
  CanGetPeerProfile,
  CanLoginEditor,
  CanDeleteComments,
  CanCreateCommentRatingSystem,
  CanUpdateCommentRatingSystem,
  CanDeleteCommentRatingSystem,
  CanCreateTag,
  CanUpdateTag,
  CanGetTags,
  CanDeleteTag,
  CanGetPoll,
  CanUpdatePoll,
  CanDeletePoll,
  CanCreatePoll,
  CanGetEvent,
  CanGetEvents,
  CanCreateEvent,
  CanUpdateEvent,
  CanDeleteEvent,
  CanPublishEvent,
  CanCreateConsent,
  CanUpdateConsent,
  CanDeleteConsent,
  CanGetSubscriptionFlows,
  CanGetMailTemplates,
  CanGetMailLogs,
  CanManageUserDeliveryMode,
  CanGetPeriodicJobLog,
  CanCreateApprovedComment,
  CanCreateBlockTemplate,
  CanUpdateBlockTemplate,
  CanDeleteBlockTemplate,
  CanCreateArticleTemplate,
  CanUpdateArticleTemplate,
  CanDeleteArticleTemplate,
  CanCreatePageTemplate,
  CanUpdatePageTemplate,
  CanDeletePageTemplate,
  CanGetNewsletterCampaigns,
  CanCreateNewsletterCampaign,
  CanUpdateNewsletterCampaign,
  CanDeleteNewsletterCampaign,
  CanPublishNewsletterCampaign,
  CanPreview,
  CanGetWebsiteSettings,
  CanUpdateWebsiteSettings,
] as const;

export const PeerPermissions = [
  CanGetPeerProfile,
  CanGetSharedArticle,
  CanGetSharedArticles,
] as const;

export const CrossOrganizationPermissions = [
  CanGetOtherOrganizationEvents,
  CanUpdateOtherOrganizationEvents,
  CanDeleteOtherOrganizationEvents,
  CanGetOtherOrganizations,
  CanUpdateOtherOrganizations,
] as const;

export const AgendaAdminPermissions = [
  CanGetEvent,
  CanGetEvents,
  CanCreateEvent,
  CanUpdateEvent,
  CanDeleteEvent,
  CanPublishEvent,
  CanGetOtherOrganizationEvents,
  CanUpdateOtherOrganizationEvents,
  CanDeleteOtherOrganizationEvents,
  CanCreateOrganization,
  CanUpdateOrganization,
  CanDeleteOrganization,
  CanUpdateOtherOrganizations,
  CanGetOtherOrganizations,
  CanLoginEditor,
  CanPreview,
  CanGetTags,
  CanGetImage,
  CanGetImages,
  CanCreateImage,
  CanGetUsers,
] as const;
