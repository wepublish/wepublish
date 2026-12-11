// Kept out of tsri-base-teaser: every teaser imports this enum and the base
// teaser imports every teaser, so defining it there makes an import cycle that
// crashes `cond([...])` whenever a teaser module is loaded first.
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
