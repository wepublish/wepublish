import { TeaserSlotsBlock } from '@wepublish/block-content/website';
import { BuilderTeaserSlotsBlockProps } from '@wepublish/website/builder';
import { cond, T } from 'ramda';

import { ArticleList, isArticleList } from '../article-list/article-list';
import { EventList, isEventList } from '../event-list/event-list';
import { HeroLinks, isHeroLinks } from '../hero/hero-links';
import { isLatestNews, LatestNews } from '../latest-news/latest-news';
import { isLogoBand, LogoBand } from '../logo-band/logo-band';
import { isMediaList, MediaList } from '../media-list/media-list';
import { isNetworkNews, NetworkNews } from '../network-news/network-news';
import { isOffers, Offers } from '../offers/offers';
import { isPeople, isPeopleList, People, PeopleList } from '../people/people';
import { isTeaserCards, TeaserCards } from '../teaser-cards/teaser-cards';
import {
  isTeaserSlotsExpertise,
  TeaserSlotsExpertise,
} from './teaser-slots-expertise';
import {
  isTeaserSlotsLogoWall,
  TeaserSlotsLogoWall,
} from './teaser-slots-logo-wall';
import { isTeaserSlotsNews, TeaserSlotsNews } from './teaser-slots-news';
import {
  isTeaserSlotsServices,
  TeaserSlotsServices,
} from './teaser-slots-services';

// Each block renders as an element of its own (not called as a function), so
// that its hooks belong to it
export const WepBaseTeaserSlots = cond([
  [
    isHeroLinks,
    (props: BuilderTeaserSlotsBlockProps) => <HeroLinks {...props} />,
  ],
  [isOffers, (props: BuilderTeaserSlotsBlockProps) => <Offers {...props} />],
  [
    isArticleList,
    (props: BuilderTeaserSlotsBlockProps) => <ArticleList {...props} />,
  ],
  [
    isEventList,
    (props: BuilderTeaserSlotsBlockProps) => <EventList {...props} />,
  ],
  [
    isMediaList,
    (props: BuilderTeaserSlotsBlockProps) => <MediaList {...props} />,
  ],
  [
    isNetworkNews,
    (props: BuilderTeaserSlotsBlockProps) => <NetworkNews {...props} />,
  ],
  [
    isLatestNews,
    (props: BuilderTeaserSlotsBlockProps) => <LatestNews {...props} />,
  ],
  [
    isTeaserCards,
    (props: BuilderTeaserSlotsBlockProps) => <TeaserCards {...props} />,
  ],
  [
    isLogoBand,
    (props: BuilderTeaserSlotsBlockProps) => <LogoBand {...props} />,
  ],
  [isPeople, (props: BuilderTeaserSlotsBlockProps) => <People {...props} />],
  [
    isPeopleList,
    (props: BuilderTeaserSlotsBlockProps) => <PeopleList {...props} />,
  ],
  [
    isTeaserSlotsExpertise,
    (props: BuilderTeaserSlotsBlockProps) => (
      <TeaserSlotsExpertise {...props} />
    ),
  ],
  [
    isTeaserSlotsServices,
    (props: BuilderTeaserSlotsBlockProps) => <TeaserSlotsServices {...props} />,
  ],
  [
    isTeaserSlotsNews,
    (props: BuilderTeaserSlotsBlockProps) => <TeaserSlotsNews {...props} />,
  ],
  [
    isTeaserSlotsLogoWall,
    (props: BuilderTeaserSlotsBlockProps) => <TeaserSlotsLogoWall {...props} />,
  ],
  // Every other block style: the teaser slots of the library
  [T, (props: BuilderTeaserSlotsBlockProps) => <TeaserSlotsBlock {...props} />],
]);
