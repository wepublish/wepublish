import { CROWDFUNDING_SHARED_NAMESPACES } from '@wepublish/crowdfunding/api';
import { ENGAGEMENT_SHARED_NAMESPACES } from '@wepublish/engagement/api';
import { EVENTS_IMPORT_SHARED_NAMESPACES } from '@wepublish/event/import/api';
import { FEATURES_SHARED_NAMESPACES } from '@wepublish/features/api';
import { GOOGLE_ANALYTICS_SHARED_NAMESPACES } from '@wepublish/google-analytics/api';
import { MEMBER_PLAN_SHARED_NAMESPACES } from '@wepublish/member-plan/api';
import { NAVIGATION_SHARED_NAMESPACES } from '@wepublish/navigation/api';
import { PEERING_SHARED_NAMESPACES } from '@wepublish/peering/api';
import { PLAUSIBLE_SHARED_NAMESPACES } from '@wepublish/plausible/api';
import { PUBLIC_CONTENT_SHARED_NAMESPACES } from '@wepublish/public-content-cache/api';
import { SETTINGS_SHARED_NAMESPACES } from '@wepublish/settings/api';
import { TRACKING_PIXEL_SHARED_NAMESPACES } from '@wepublish/tracking-pixel/api';
import { UMAMI_SHARED_NAMESPACES } from '@wepublish/umami/api';

export const API_SHARED_NAMESPACES: readonly string[] = [
  ...PUBLIC_CONTENT_SHARED_NAMESPACES,
  ...SETTINGS_SHARED_NAMESPACES,
  ...NAVIGATION_SHARED_NAMESPACES,
  ...ENGAGEMENT_SHARED_NAMESPACES,
  ...MEMBER_PLAN_SHARED_NAMESPACES,
  ...PEERING_SHARED_NAMESPACES,
  ...CROWDFUNDING_SHARED_NAMESPACES,
  ...GOOGLE_ANALYTICS_SHARED_NAMESPACES,
  ...PLAUSIBLE_SHARED_NAMESPACES,
  ...UMAMI_SHARED_NAMESPACES,
  ...TRACKING_PIXEL_SHARED_NAMESPACES,
  ...FEATURES_SHARED_NAMESPACES,
  ...EVENTS_IMPORT_SHARED_NAMESPACES,
];
