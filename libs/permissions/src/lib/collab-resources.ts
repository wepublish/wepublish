import {
  CanCreateAuthor,
  CanCreateDocument,
  CanCreateMemberPlan,
  CanCreateNavigation,
  CanUpdateBanner,
  CanUpdateConsent,
  CanUpdateCrowdfunding,
  CanUpdateDiscountCode,
  CanUpdateEvent,
  CanUpdateGiftCodes,
  CanUpdateGoodie,
  CanUpdatePaywall,
  CanUpdatePeerProfile,
  CanUpdatePoll,
  CanUpdateTag,
  CanUpdateWebsiteSettings,
  Permission,
} from './permissions';

export const CollabResources = {
  author: { write: [CanCreateAuthor] },
  banner: { write: [CanUpdateBanner] },
  consent: { write: [CanUpdateConsent] },
  crowdfunding: { write: [CanUpdateCrowdfunding] },
  discountCode: { write: [CanUpdateDiscountCode] },
  document: { write: [CanCreateDocument] },
  event: { write: [CanUpdateEvent] },
  giftCodeOffer: { write: [CanUpdateGiftCodes] },
  goodie: { write: [CanUpdateGoodie] },
  memberPlan: { write: [CanCreateMemberPlan] },
  navigation: { write: [CanCreateNavigation] },
  paywall: { write: [CanUpdatePaywall] },
  peerProfile: { write: [CanUpdatePeerProfile] },
  poll: { write: [CanUpdatePoll] },
  tag: { write: [CanUpdateTag] },
  websiteFonts: { write: [CanUpdateWebsiteSettings] },
  websiteTheme: { write: [CanUpdateWebsiteSettings] },
} satisfies Record<string, { write: Permission[] }>;

export type CollabResource = keyof typeof CollabResources;

export const COLLAB_PROTOCOL = 'wepublish-collab';
export const COLLAB_ONLINE_ROOM = 'online';
export const COLLAB_ONLINE_MESSAGE = 5;
export const COLLAB_TENANT_PATTERN = /^[a-z0-9][a-z0-9-]{0,62}$/;
export const COLLAB_TICKET_AUDIENCE = 'collab';
export const COLLAB_TICKET_MESSAGE = 4;
export const COLLAB_TICKET_EXPIRED = 4000;

const ROOM_PATTERN = /^([a-zA-Z]+)(?::([\w-]{1,64}))?$/;

export const collabResourceOf = (room: string): CollabResource | undefined => {
  const resource = ROOM_PATTERN.exec(room)?.[1];

  return resource && Object.hasOwn(CollabResources, resource) ?
      (resource as CollabResource)
    : undefined;
};
