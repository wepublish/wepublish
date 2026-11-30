import { BuilderTeaserProps } from '@wepublish/website/builder';
import { cond, T } from 'ramda';

import { isTeaserCompactNews, TeaserCompactNews } from './teaser-compact-news';
import {
  isTeaserFullsizeImage,
  TeaserFullsizeImage,
} from './teaser-fullsize-image';
import { isTeaserHeroTeaser, TeaserHeroTeaser } from './teaser-hero-teaser';
import { isTeaserImageOnly, TeaserImageOnly } from './teaser-image-only';
import { isTeaserMoreAbout, TeaserMoreAbout } from './teaser-more-about';
import { isTeaserNoImage, TeaserNoImage } from './teaser-no-image';
import {
  isTeaserNoImageAltColor,
  TeaserNoImageAltColor,
} from './teaser-no-image-alt-color';
import {
  DailyBriefingTeaser,
  isDailyBriefingTeaser,
} from './teaser-sidebar-daily-briefing';
import { isTeaserEvents, TeaserEvents } from './teaser-sidebar-events';
import {
  isTeaserShopProducts,
  TeaserShopProducts,
} from './teaser-sidebar-shop-products';
import { isTeaserTsriLove, TeaserTsriLove } from './teaser-sidebar-tsri-love';
import { isTeaserTopicMeta, TeaserTopicMeta } from './teaser-topic-meta';
import { isTeaserTwoCol, TeaserTwoCol } from './teaser-two-col';
import {
  isTeaserTwoColAltColor,
  TeaserTwoColAltColor,
} from './teaser-two-col-alt-color';
import {
  isTeaserTwoColAuthor,
  TeaserTwoColAuthor,
} from './teaser-two-col-author';
import {
  isTeaserTwoColNoMeta,
  TeaserTwoColNoMeta,
} from './teaser-two-col-no-meta';
import { isTeaserTwoRow, TeaserTwoRow } from './teaser-two-row';
import {
  isTeaserTwoRowAuthor,
  TeaserTwoRowAuthor,
} from './teaser-two-row-author';

export enum TsriTeaserType {
  CompactNews = 'T_CompactNews',
  DailyBriefing = 'SB_DailyBriefing',
  FullsizeImage = 'T_FullsizeImage',
  MoreAbout = 'T_MoreAbout',
  TopicMeta = 'T_TopicMeta',
  NoImage = 'T_NoImage',
  NoImageAltColor = 'T_NoImageAltColor',
  TwoColAuthor = 'T_TwoColAuthor',
  TwoCol = 'T_TwoCol',
  TwoColNoMeta = 'T_TwoColNoMeta',
  TwoColAltColor = 'T_TwoColAltColor',
  TwoRowAuthor = 'T_TwoRowAuthor',
  TwoRow = 'T_TwoRow',
  HeroTeaser = 'T_HeroTeaser',
  ImageOnly = 'T_ImageOnly',
  Default = 'TsriTeaser',
  Events = 'SB_Events',
  ShopProducts = 'SB_ShopProducts',
  TsriLove = 'SB_TsriLove',
}

export const TsriBaseTeaser = cond([
  [isTeaserCompactNews, props => <TeaserCompactNews {...props} />],
  [isTeaserTsriLove, props => <TeaserTsriLove {...props} />],
  [isTeaserShopProducts, props => <TeaserShopProducts {...props} />],
  [isTeaserEvents, props => <TeaserEvents {...props} />],
  [isTeaserHeroTeaser, props => <TeaserHeroTeaser {...props} />],
  [isTeaserFullsizeImage, props => <TeaserFullsizeImage {...props} />],
  [isTeaserImageOnly, props => <TeaserImageOnly {...props} />],
  [isTeaserNoImage, props => <TeaserNoImage {...props} />],
  [isTeaserNoImageAltColor, props => <TeaserNoImageAltColor {...props} />],
  [isTeaserTopicMeta, props => <TeaserTopicMeta {...props} />],
  [isTeaserMoreAbout, props => <TeaserMoreAbout {...props} />],
  [isTeaserTwoRow, props => <TeaserTwoRow {...props} />],
  [isTeaserTwoCol, props => <TeaserTwoCol {...props} />],
  [isTeaserTwoColNoMeta, props => <TeaserTwoColNoMeta {...props} />],
  [isTeaserTwoColAuthor, props => <TeaserTwoColAuthor {...props} />],
  [isTeaserTwoColAltColor, props => <TeaserTwoColAltColor {...props} />],
  [isTeaserTwoRowAuthor, props => <TeaserTwoRowAuthor {...props} />],
  [isDailyBriefingTeaser, props => <DailyBriefingTeaser {...props} />],
  [T, props => <TeaserFullsizeImage {...props} />], // default teaser
  [
    T,
    (props: BuilderTeaserProps) => (
      <div>
        TsriTeaser fallback - unknown teaser type. blockStyle:
        {props.blockStyle}
      </div>
    ),
  ],
]);
