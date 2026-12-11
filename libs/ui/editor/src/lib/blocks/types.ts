import {
  ArticleWithoutBlocksFragment,
  BlockContentInput,
  BlockTimingInput,
  BlockWithAlignment,
  CommentBlockCommentFragment,
  EditorBlockType,
  FullBlockFragment,
  FullCrowdfundingFragment,
  FullEventFragment,
  FullImageFragment,
  FullPollFragment,
  FullTagFragment,
  FullTeaserFragment,
  MailchimpFormOptionsLayout,
  NestedBlockTemplateBlockFragment,
  PageWithoutBlocksFragment,
  SubscribeBlock,
  SubscribeBlockField,
  SubscribePeriodicityDisplay,
  TeaserInput,
  TeaserListBlockSort,
  TeaserSlotsAutofillConfigInput,
  TeaserSlotType,
  TeaserType,
  TeaserWhereInput,
} from '@wepublish/editor/api';
import type { RichtextJSONDocument } from '@wepublish/richtext';
import nanoid from 'nanoid';

import { BlockListValue } from '../atoms/blockList';
import { ListValue } from '../atoms/listInput';
import { TeaserMetadataProperty } from '../panel/teaserEditPanel';

/**
 * The FullTeaser fragment does not select `__typename`, so the generated
 * union lacks a discriminant even though Apollo Client always adds the
 * field to the response data at runtime. The per-variant fragment types are
 * not emitted anymore either, so they get narrowed out of the combined union
 * by the field that is unique to each variant.
 */
type FullTeaser_ArticleTeaser_Fragment = Extract<
  FullTeaserFragment,
  { article: unknown }
>;
type FullTeaser_CustomTeaser_Fragment = Extract<
  FullTeaserFragment,
  { contentUrl: unknown }
>;
type FullTeaser_EventTeaser_Fragment = Extract<
  FullTeaserFragment,
  { event: unknown }
>;
type FullTeaser_PageTeaser_Fragment = Extract<
  FullTeaserFragment,
  { page: unknown }
>;

type FullTeaserFragmentWithTypename =
  | (FullTeaser_ArticleTeaser_Fragment & { __typename: 'ArticleTeaser' })
  | (FullTeaser_CustomTeaser_Fragment & { __typename: 'CustomTeaser' })
  | (FullTeaser_EventTeaser_Fragment & { __typename: 'EventTeaser' })
  | (FullTeaser_PageTeaser_Fragment & { __typename: 'PageTeaser' });

export interface BaseBlockValue {
  blockStyle?: string | null;
  disabled?: boolean | null;
  timing?: BlockTimingInput | null;
  shouldDisplay?: boolean | null;
}

export interface RichTextBlockValue extends BaseBlockValue {
  richText: RichtextJSONDocument | null | undefined;
}

export interface ImageBlockValue extends BaseBlockValue {
  image: FullImageFragment | null;
  caption: string;
  linkUrl?: string;
}

export interface GalleryImageEdge {
  image: FullImageFragment | null;
  caption: string;
}

export interface ImageGalleryBlockValue extends BaseBlockValue {
  images: GalleryImageEdge[];
}

export interface ListicleItem {
  title: string | null | undefined;
  image: FullImageFragment | null;
  richText: RichtextJSONDocument | null | undefined;
}

export interface ListicleBlockValue extends BaseBlockValue {
  items: ListValue<ListicleItem>[];
}

export interface TitleBlockValue extends BaseBlockValue {
  preTitle: string;
  title: string;
  lead: string;
}

export interface HTMLBlockValue extends BaseBlockValue {
  html: string;
}

export interface SubscribeBlockValue extends BaseBlockValue {
  memberPlanIds: string[];
  memberPlanRenderSettings: SubscribeBlock['memberPlanRenderSettings'];
  fields: SubscribeBlockField[];
  periodicityDisplay?: SubscribePeriodicityDisplay | null;
  showGoodies: boolean;
  showDiscountCodes: boolean;
  goodieMinValue?: number | null;
  goodieMinValueAppliesToUpgrade: boolean;
  hideRepeatGoodieOnUpgrade: boolean;
  showGiftCodeRedemption?: boolean;
  giftCodeRedemptionPageId?: string | null;
  giftCodeRedemptionLinkText?: string | null;
}

export interface RedeemGiftCodeBlockValue extends BaseBlockValue {
  fields: SubscribeBlockField[];
}

export interface GiftCodeOffersBlockValue extends BaseBlockValue {
  fields: SubscribeBlockField[];
  giftCodeOfferIds: string[];
  defaultGiftCodeOfferId?: string | null;
  showDiscountCodes: boolean;
  askRecipientName: boolean;
}

export interface MailchimpFormInterestOptionValue {
  id: string;
  name: string;
  description?: string | null;
  image?: FullImageFragment | null;
}

/**
 * The name an interest option gets when another interest is picked: an empty
 * name or the label of the previous interest follows the pick, a name the
 * editor typed stays.
 */
export const nameForPickedInterest = (
  option: Pick<MailchimpFormInterestOptionValue, 'id' | 'name'>,
  pickedId: string | null,
  labelOf: (id: string | null) => string | undefined
) =>
  !option.name || option.name === labelOf(option.id) ?
    (labelOf(pickedId) ?? '')
  : option.name;

export interface MailchimpFormFieldConfigValue {
  inputType?: string | null;
  name?: string | null;
  label?: string | null;
  description?: string | null;
  required?: boolean | null;
  urlParam?: string | null;
  defaultValue?: string | null;
  value?: string | null;
  optionsLayout: MailchimpFormOptionsLayout;
  options: MailchimpFormInterestOptionValue[];
}

export interface MailchimpFormStepValue {
  skipIfFieldsFilled: string[];
  skipIfInterestsFilled: string[];
  showIfInterestsFilled: string[];
  inputs: MailchimpFormFieldConfigValue[];
}

export interface MailchimpFormSuccessOptionValue {
  label: string;
  background: string;
  url: string;
  mergeFieldName?: string | null;
  mergeFieldValue?: string | null;
}

export interface MailchimpFormSuccessPageValue {
  description?: string | null;
  options: MailchimpFormSuccessOptionValue[];
}

export interface MailchimpFormBlockValue extends BaseBlockValue {
  syncProviderId?: string | null;
  listId?: string | null;
  interests: string[];
  autoFocus: boolean;
  doubleOptIn?: boolean | null;
  buttonColor?: string | null;
  buttonFontColor?: string | null;
  submitButtonLabel?: string | null;
  steps: MailchimpFormStepValue[];
  successUrl?: string | null;
  successPage?: MailchimpFormSuccessPageValue | null;
}

export interface PollBlockValue extends BaseBlockValue {
  poll: Pick<FullPollFragment, 'id' | 'question'> | null | undefined;
}

export interface CrowdfundingBlockValue extends BaseBlockValue {
  crowdfunding: Partial<FullCrowdfundingFragment> | null | undefined;
}

export interface EventBlockValue extends BaseBlockValue {
  filter: Partial<{
    tags: string[] | null;
    events: string[] | null;
  }>;
  events: FullEventFragment[];
}

export interface CommentBlockValue extends BaseBlockValue {
  filter: Partial<{
    item: string | null;
    tags: string[] | null;
    comments: string[] | null;
  }>;
  comments: CommentBlockCommentFragment[];
}

export interface QuoteBlockValue extends BaseBlockValue {
  quote: string;
  author: string;
  image?: FullImageFragment | null;
}

export interface LinkPageBreakBlockValue extends BaseBlockValue {
  text: string;
  richText: RichTextBlockValue['richText'];
  linkURL: string;
  linkText: string;
  linkTarget?: string;
  hideButton: boolean;
  image?: FullImageFragment;
}

export type FlexBlockWithAlignment = {
  alignment: BlockWithAlignment['alignment'];
  block?: BlockValue | null;
};

export interface FlexBlockValue extends BaseBlockValue {
  blocks: Array<FlexBlockWithAlignment>;
}

export interface BlockTemplateBlockValue extends BaseBlockValue {
  template?: NestedBlockTemplateBlockFragment['template'];
}

export enum EmbedType {
  StreamableVideo = 'streamableVideo',
  FacebookPost = 'facebookPost',
  FacebookVideo = 'facebookVideo',
  InstagramPost = 'instagramPost',
  TwitterTweet = 'twitterTweet',
  VimeoVideo = 'vimeoVideo',
  YouTubeVideo = 'youTubeVideo',
  SoundCloudTrack = 'soundCloudTrack',
  PolisConversation = 'polisConversation',
  TikTokVideo = 'tikTokVideo',
  BildwurfAd = 'bildwurfAd',
  Other = 'other',
}

interface FacebookPostEmbed extends BaseBlockValue {
  type: EmbedType.FacebookPost;
  userID: string | null | undefined;
  postID: string | null | undefined;
}

interface FacebookVideoEmbed extends BaseBlockValue {
  type: EmbedType.FacebookVideo;
  userID: string | null | undefined;
  videoID: string | null | undefined;
}

interface StreamableVideoEmbed extends BaseBlockValue {
  type: EmbedType.StreamableVideo;
  videoID: string | null | undefined;
}

interface InstagramPostEmbed extends BaseBlockValue {
  type: EmbedType.InstagramPost;
  postID: string | null | undefined;
}

interface TwitterTweetEmbed extends BaseBlockValue {
  type: EmbedType.TwitterTweet;
  userID: string | null | undefined;
  tweetID: string | null | undefined;
}

interface VimeoVideoEmbed extends BaseBlockValue {
  type: EmbedType.VimeoVideo;
  videoID: string | null | undefined;
}

interface YouTubeVideoEmbed extends BaseBlockValue {
  type: EmbedType.YouTubeVideo;
  videoID: string | null | undefined;
}

interface SoundCloudTrackEmbed extends BaseBlockValue {
  type: EmbedType.SoundCloudTrack;
  trackID: string | null | undefined;
}

interface PolisConversationEmbed extends BaseBlockValue {
  type: EmbedType.PolisConversation;
  conversationID: string | null | undefined;
}

interface TikTokVideoEmbed extends BaseBlockValue {
  type: EmbedType.TikTokVideo;
  videoID: string | null | undefined;
  userID: string | null | undefined;
}

interface BildwurfAdEmbed extends BaseBlockValue {
  type: EmbedType.BildwurfAd;
  zoneID: string | null | undefined;
}

export interface OtherEmbed extends BaseBlockValue {
  type: EmbedType.Other;
  url?: string;
  title?: string;
  width?: number;
  height?: number;
  styleCustom?: string;
  sandbox?: string;
}

export type EmbedBlockValue =
  | FacebookPostEmbed
  | FacebookVideoEmbed
  | InstagramPostEmbed
  | TwitterTweetEmbed
  | VimeoVideoEmbed
  | YouTubeVideoEmbed
  | SoundCloudTrackEmbed
  | PolisConversationEmbed
  | StreamableVideoEmbed
  | TikTokVideoEmbed
  | BildwurfAdEmbed
  | OtherEmbed;

export enum MetaDataType {
  General = 'general',
  SocialMedia = 'socialMedia',
  Properties = 'properties',
  Comments = 'Comments',
  Tracking = 'Tracking',
  Seo = 'seo',
}

export interface ArticleTeaserLink {
  type: TeaserType.Article;
  article: ArticleWithoutBlocksFragment;
}

export interface PageTeaserLink {
  type: TeaserType.Page;
  page: PageWithoutBlocksFragment;
}

export interface EventTeaserLink {
  type: TeaserType.Event;
  event: FullEventFragment;
}

export interface CustomTeaserLink extends BaseTeaser {
  type: TeaserType.Custom;
  contentUrl?: string | null;
  properties?: TeaserMetadataProperty[];
  openInNewTab?: boolean | null;
}

export type TeaserLink =
  ArticleTeaserLink | PageTeaserLink | CustomTeaserLink | EventTeaserLink;

export interface BaseTeaser {
  image?: FullImageFragment | null;
  preTitle?: string | null;
  title?: string | null;
  lead?: string | null;
}

export interface ArticleTeaser extends ArticleTeaserLink, BaseTeaser {}

export interface PageTeaser extends PageTeaserLink, BaseTeaser {}

export interface CustomTeaser extends CustomTeaserLink, BaseTeaser {}

export interface EventTeaser extends EventTeaserLink, BaseTeaser {}

export type Teaser = ArticleTeaser | PageTeaser | CustomTeaser | EventTeaser;

export type TeaserSlot = {
  type: TeaserSlotType;
  teaser?: Teaser | null;
};

export interface TeaserListBlockValue extends BaseBlockValue {
  title?: string | null;
  filter: {
    tags?: string[] | null;
    tagObjects: Pick<FullTagFragment, 'id' | 'tag'>[];
    where?: TeaserWhereInput | null;
  };
  teaserType: TeaserType;
  skip: number;
  take: number;
  sort?: TeaserListBlockSort | null;
  teasers: Array<[string, Teaser]>;
}

export interface TeaserGridBlockValue extends BaseBlockValue {
  title?: string | null;
  teasers: Array<[string, Teaser | null]>;
  numColumns: number;
}

export interface FlexAlignment {
  i: string;
  x: number;
  y: number;
  w: number;
  h: number;
  static: boolean;
}

export interface FlexTeaser {
  alignment: FlexAlignment;
  teaser: Teaser | null;
}

export interface TeaserGridFlexBlockValue extends BaseBlockValue {
  title?: string | null;
  flexTeasers: FlexTeaser[];
}

export interface TeaserSlotsBlockValue extends BaseBlockValue {
  title?: string | null;
  autofillConfig: TeaserSlotsAutofillConfigInput;
  slots: Array<TeaserSlot>;
  autofillTeasers: Array<Teaser | null>;
  teasers: Array<Teaser | null>;
}

export type RichTextBlockListValue = BlockListValue<
  EditorBlockType.RichText,
  RichTextBlockValue
>;
export type ImageBlockListValue = BlockListValue<
  EditorBlockType.Image,
  ImageBlockValue
>;
export type ImageGalleryBlockListValue = BlockListValue<
  EditorBlockType.ImageGallery,
  ImageGalleryBlockValue
>;
export type ListicleBlockListValue = BlockListValue<
  EditorBlockType.Listicle,
  ListicleBlockValue
>;
export type TitleBlockListValue = BlockListValue<
  EditorBlockType.Title,
  TitleBlockValue
>;
export type QuoteBlockListValue = BlockListValue<
  EditorBlockType.Quote,
  QuoteBlockValue
>;
export type EmbedBlockListValue = BlockListValue<
  EditorBlockType.Embed,
  EmbedBlockValue
>;
export type LinkPageBreakBlockListValue = BlockListValue<
  EditorBlockType.LinkPageBreak,
  LinkPageBreakBlockValue
>;

export type TeaserListBlockListValue = BlockListValue<
  EditorBlockType.TeaserList,
  TeaserListBlockValue
>;
export type TeaserGridBlock1ListValue = BlockListValue<
  EditorBlockType.TeaserGrid1,
  TeaserGridBlockValue
>;
export type TeaserGridBlock6ListValue = BlockListValue<
  EditorBlockType.TeaserGrid6,
  TeaserGridBlockValue
>;

export type TeaserGridFlexBlockListValue = BlockListValue<
  EditorBlockType.TeaserGridFlex,
  TeaserGridFlexBlockValue
>;

export type TeaserSlotsBlockListValue = BlockListValue<
  EditorBlockType.TeaserSlots,
  TeaserSlotsBlockValue
>;

export type HTMLBlockListValue = BlockListValue<
  EditorBlockType.Html,
  HTMLBlockValue
>;

export type PollBlockListValue = BlockListValue<
  EditorBlockType.Poll,
  PollBlockValue
>;
export type CrowdfundingBlockListValue = BlockListValue<
  EditorBlockType.Crowdfunding,
  CrowdfundingBlockValue
>;
export type SubscribeBlockListValue = BlockListValue<
  EditorBlockType.Subscribe,
  SubscribeBlockValue
>;
export type RedeemGiftCodeBlockListValue = BlockListValue<
  EditorBlockType.RedeemGiftCode,
  RedeemGiftCodeBlockValue
>;
export type GiftCodeOffersBlockListValue = BlockListValue<
  EditorBlockType.GiftCodeOffers,
  GiftCodeOffersBlockValue
>;
export type MailchimpFormBlockListValue = BlockListValue<
  EditorBlockType.MailchimpForm,
  MailchimpFormBlockValue
>;

export type CommentBlockListValue = BlockListValue<
  EditorBlockType.Comment,
  CommentBlockValue
>;

export type EventBlockListValue = BlockListValue<
  EditorBlockType.Event,
  EventBlockValue
>;

export type FlexBlockListValue = BlockListValue<
  EditorBlockType.FlexBlock,
  FlexBlockValue
>;
export type BlockTemplateListValue = BlockListValue<
  EditorBlockType.BlockTemplate,
  BlockTemplateBlockValue
>;

export type BlockValue =
  | TitleBlockListValue
  | RichTextBlockListValue
  | ImageBlockListValue
  | ImageGalleryBlockListValue
  | ListicleBlockListValue
  | QuoteBlockListValue
  | EmbedBlockListValue
  | LinkPageBreakBlockListValue
  | TeaserGridBlock1ListValue
  | TeaserGridBlock6ListValue
  | TeaserGridFlexBlockListValue
  | TeaserSlotsBlockListValue
  | HTMLBlockListValue
  | SubscribeBlockListValue
  | RedeemGiftCodeBlockListValue
  | GiftCodeOffersBlockListValue
  | MailchimpFormBlockListValue
  | PollBlockListValue
  | CrowdfundingBlockListValue
  | CommentBlockListValue
  | EventBlockListValue
  | TeaserListBlockListValue
  | FlexBlockListValue
  | BlockTemplateListValue;

export function mapBlockValueToBlockInput(
  block: BlockValue
): BlockContentInput {
  const input = mapBlockValueToContentInput(block);
  const [kind, value] = Object.entries(input)[0] as [
    keyof BlockContentInput,
    object,
  ];

  return {
    [kind]: { ...value, timing: block.value.timing ?? null },
  } as BlockContentInput;
}

function mapBlockValueToContentInput(block: BlockValue): BlockContentInput {
  switch (block.type) {
    case EditorBlockType.Comment:
      return {
        comment: {
          filter: {
            item: block.value?.filter.item,
            tags: block.value?.filter.tags ?? [],
            comments: block.value?.filter.comments ?? [],
          },
          blockStyle: block.value.blockStyle,
          disabled: block.value.disabled,
        },
      };

    case EditorBlockType.Poll:
      return {
        poll: {
          pollId: block.value?.poll?.id,
          blockStyle: block.value.blockStyle,
          disabled: block.value.disabled,
        },
      };

    case EditorBlockType.Crowdfunding:
      return {
        crowdfunding: {
          crowdfundingId: block.value?.crowdfunding?.id,
          blockStyle: block.value.blockStyle,
          disabled: block.value.disabled,
        },
      };

    case EditorBlockType.Event:
      return {
        event: {
          filter: {
            events: block.value?.filter.events ?? [],
            tags: block.value?.filter.tags ?? [],
          },
          blockStyle: block.value.blockStyle,
          disabled: block.value.disabled,
        },
      };

    case EditorBlockType.Html:
      return {
        html: {
          html: block.value?.html,
          blockStyle: block.value.blockStyle,
          disabled: block.value.disabled,
        },
      };

    case EditorBlockType.Subscribe:
      return {
        subscribe: {
          blockStyle: block.value.blockStyle,
          disabled: block.value.disabled,
          memberPlanIds: block.value.memberPlanIds ?? [],
          memberPlanRenderSettings: block.value.memberPlanRenderSettings ?? [],
          fields: block.value.fields,
          periodicityDisplay: block.value.periodicityDisplay,
          showGoodies: block.value.showGoodies,
          showDiscountCodes: block.value.showDiscountCodes,
          goodieMinValue: block.value.goodieMinValue ?? null,
          goodieMinValueAppliesToUpgrade:
            block.value.goodieMinValueAppliesToUpgrade,
          hideRepeatGoodieOnUpgrade: block.value.hideRepeatGoodieOnUpgrade,
          showGiftCodeRedemption: block.value.showGiftCodeRedemption ?? false,
          giftCodeRedemptionPageId:
            block.value.giftCodeRedemptionPageId ?? null,
          giftCodeRedemptionLinkText:
            block.value.giftCodeRedemptionLinkText || null,
        },
      };

    case EditorBlockType.RedeemGiftCode:
      return {
        redeemGiftCode: {
          blockStyle: block.value.blockStyle,
          disabled: block.value.disabled,
          fields: block.value.fields,
        },
      };

    case EditorBlockType.GiftCodeOffers:
      return {
        giftCodeOffers: {
          blockStyle: block.value.blockStyle,
          disabled: block.value.disabled,
          fields: block.value.fields,
          giftCodeOfferIds: block.value.giftCodeOfferIds,
          defaultGiftCodeOfferId: block.value.defaultGiftCodeOfferId,
          showDiscountCodes: block.value.showDiscountCodes,
          askRecipientName: block.value.askRecipientName,
        },
      };

    case EditorBlockType.MailchimpForm:
      return {
        mailchimpForm: {
          blockStyle: block.value.blockStyle,
          disabled: block.value.disabled,
          syncProviderId: block.value.syncProviderId,
          listId: block.value.listId,
          interests: block.value.interests ?? [],
          autoFocus: block.value.autoFocus ?? true,
          doubleOptIn: block.value.doubleOptIn,
          buttonColor: block.value.buttonColor,
          buttonFontColor: block.value.buttonFontColor,
          submitButtonLabel: block.value.submitButtonLabel,
          successUrl: block.value.successUrl,
          steps: block.value.steps.map(step => ({
            skipIfFieldsFilled: step.skipIfFieldsFilled ?? [],
            skipIfInterestsFilled: step.skipIfInterestsFilled ?? [],
            showIfInterestsFilled: step.showIfInterestsFilled ?? [],
            inputs: step.inputs.map(input => ({
              inputType: input.inputType,
              name: input.name,
              label: input.label,
              description: input.description,
              required: input.required,
              urlParam: input.urlParam,
              defaultValue: input.defaultValue,
              value: input.value,
              optionsLayout:
                input.optionsLayout ?? MailchimpFormOptionsLayout.List,
              options: input.options
                .filter(option => !!option.id)
                .map(option => ({
                  id: option.id,
                  name: option.name,
                  description: option.description,
                  imageID: option.image?.id,
                })),
            })),
          })),
          successPage:
            block.value.successPage ?
              {
                description: block.value.successPage.description,
                options: block.value.successPage.options.map(option => ({
                  label: option.label,
                  background: option.background,
                  url: option.url,
                  mergeFieldName: option.mergeFieldName,
                  mergeFieldValue: option.mergeFieldValue,
                })),
              }
            : undefined,
        },
      };

    case EditorBlockType.Image:
      return {
        image: {
          imageID: block.value.image?.id,
          caption: block.value.caption || undefined,
          linkUrl: block.value.linkUrl,
          blockStyle: block.value.blockStyle,
          disabled: block.value.disabled,
        },
      };

    case EditorBlockType.ImageGallery:
      return {
        imageGallery: {
          images: block.value.images.map(item => ({
            caption: item.caption,
            imageID: item.image?.id,
          })),
          blockStyle: block.value.blockStyle,
          disabled: block.value.disabled,
        },
      };

    case EditorBlockType.Listicle:
      return {
        listicle: {
          items: block.value.items.map(
            ({ value: { title, richText, image } }) => ({
              title,
              richText,
              imageID: image?.id,
            })
          ),
          blockStyle: block.value.blockStyle,
          disabled: block.value.disabled,
        },
      };

    case EditorBlockType.Title:
      return {
        title: {
          preTitle: block.value.preTitle || undefined,
          title: block.value.title || undefined,
          lead: block.value.lead || undefined,
          blockStyle: block.value.blockStyle,
          disabled: block.value.disabled,
        },
      };

    case EditorBlockType.RichText:
      return {
        richText: {
          richText: block.value.richText,
          blockStyle: block.value.blockStyle,
          disabled: block.value.disabled,
        },
      };

    case EditorBlockType.Quote:
      return {
        quote: {
          quote: block.value.quote || undefined,
          author: block.value.author || undefined,
          imageID: block.value.image?.id || undefined,
          blockStyle: block.value.blockStyle,
          disabled: block.value.disabled,
        },
      };

    case EditorBlockType.LinkPageBreak:
      return {
        linkPageBreak: {
          text: block.value.text || undefined,
          linkText: block.value.linkText || undefined,
          linkURL: block.value.linkURL || undefined,
          richText: block.value.richText,
          linkTarget: block.value.linkTarget || undefined,
          hideButton: block.value.hideButton,
          imageID: block.value.image?.id || undefined,
          blockStyle: block.value.blockStyle,
          disabled: block.value.disabled,
        },
      };

    case EditorBlockType.Embed: {
      const { value } = block;

      switch (value.type) {
        case EmbedType.FacebookPost:
          return {
            facebookPost: {
              userID: value.userID,
              postID: value.postID,
              blockStyle: block.value.blockStyle,
              disabled: block.value.disabled,
            },
          };

        case EmbedType.FacebookVideo:
          return {
            facebookVideo: {
              userID: value.userID,
              videoID: value.videoID,
              blockStyle: block.value.blockStyle,
              disabled: block.value.disabled,
            },
          };

        case EmbedType.StreamableVideo:
          return {
            streamableVideo: {
              videoID: value.videoID,
              blockStyle: block.value.blockStyle,
              disabled: block.value.disabled,
            },
          };

        case EmbedType.InstagramPost:
          return {
            instagramPost: {
              postID: value.postID,
              blockStyle: block.value.blockStyle,
              disabled: block.value.disabled,
            },
          };

        case EmbedType.TwitterTweet:
          return {
            twitterTweet: {
              userID: value.userID,
              tweetID: value.tweetID,
              blockStyle: block.value.blockStyle,
              disabled: block.value.disabled,
            },
          };

        case EmbedType.VimeoVideo:
          return {
            vimeoVideo: {
              videoID: value.videoID,
              blockStyle: block.value.blockStyle,
              disabled: block.value.disabled,
            },
          };

        case EmbedType.YouTubeVideo:
          return {
            youTubeVideo: {
              videoID: value.videoID,
              blockStyle: block.value.blockStyle,
              disabled: block.value.disabled,
            },
          };

        case EmbedType.SoundCloudTrack:
          return {
            soundCloudTrack: {
              trackID: value.trackID,
              blockStyle: block.value.blockStyle,
              disabled: block.value.disabled,
            },
          };

        case EmbedType.PolisConversation:
          return {
            polisConversation: {
              conversationID: value.conversationID,
              blockStyle: block.value.blockStyle,
              disabled: block.value.disabled,
            },
          };

        case EmbedType.TikTokVideo:
          return {
            tikTokVideo: {
              videoID: value.videoID,
              userID: value.userID,
              blockStyle: block.value.blockStyle,
              disabled: block.value.disabled,
            },
          };

        case EmbedType.BildwurfAd:
          return {
            bildwurfAd: {
              zoneID: value.zoneID,
              blockStyle: block.value.blockStyle,
              disabled: block.value.disabled,
            },
          };

        case EmbedType.Other:
          return {
            embed: {
              title: value.title,
              url: value.url,
              width: value.width,
              height: value.height,
              styleCustom: value.styleCustom,
              sandbox: value.sandbox,
              blockStyle: block.value.blockStyle,
              disabled: block.value.disabled,
            },
          };
      }
      break;
    }

    case EditorBlockType.TeaserList:
      return {
        teaserList: {
          title: block.value.title,
          filter: {
            tags: block.value.filter.tags || [],
            ...(block.value.filter.where && {
              where: block.value.filter.where,
            }),
          },
          take: block.value.take,
          skip: block.value.skip,
          blockStyle: block.value.blockStyle,
          disabled: block.value.disabled,
          teaserType: block.value.teaserType,
          sort: block.value.sort,
        },
      };

    case EditorBlockType.TeaserSlots:
      return {
        teaserSlots: {
          title: block.value.title,
          autofillConfig: {
            ...(block.value.autofillConfig.enabled ?
              {
                ...block.value.autofillConfig,
                filter: {
                  tags: block.value.autofillConfig.filter?.tags,
                },
              }
            : {
                enabled: false,
              }),
            enabled: block.value.autofillConfig.enabled ?? false,
          },
          slots: block.value.slots.map(({ teaser, ...slot }) => {
            return {
              ...slot,
              teaser: mapTeaserToTeaserInput(teaser),
            };
          }) ?? [
            { type: TeaserSlotType.Manual },
            { type: TeaserSlotType.Manual },
            { type: TeaserSlotType.Manual },
            { type: TeaserSlotType.Manual },
            { type: TeaserSlotType.Manual },
            { type: TeaserSlotType.Manual },
          ],
          blockStyle: block.value.blockStyle,
          disabled: block.value.disabled,
        },
      };

    case EditorBlockType.TeaserGridFlex:
      return {
        teaserGridFlex: {
          title: block.value.title,
          flexTeasers: block.value.flexTeasers.map(flexTeaser => ({
            teaser: mapTeaserToTeaserInput(flexTeaser.teaser),
            alignment: {
              i: flexTeaser.alignment.i,
              x: flexTeaser.alignment.x,
              y: flexTeaser.alignment.y,
              w: flexTeaser.alignment.w,
              h: flexTeaser.alignment.h,
              static: flexTeaser.alignment.static ?? false,
            },
          })),
          blockStyle: block.value.blockStyle,
          disabled: block.value.disabled,
        },
      };

    case EditorBlockType.TeaserGrid1:
    case EditorBlockType.TeaserGrid6:
      return {
        teaserGrid: {
          title: block.value.title,
          teasers: block.value.teasers.map(([, teaser]) =>
            mapTeaserToTeaserInput(teaser)
          ),
          numColumns: block.value.numColumns,
          blockStyle: block.value.blockStyle,
          disabled: block.value.disabled,
        },
      };

    case EditorBlockType.FlexBlock: {
      const flexBlock = {
        blocks: block.value.blocks.map(nb => ({
          alignment: nb.alignment,
          block:
            nb.block ? mapBlockValueToBlockInput(nb.block as BlockValue) : null,
        })),
        blockStyle: block.value.blockStyle,
        disabled: block.value.disabled,
      };

      return { flexBlock };
    }
    case EditorBlockType.BlockTemplate: {
      return {
        blockTemplate: {
          templateId: block.value.template?.id ?? '',
          blockStyle: block.value.blockStyle,
          disabled: block.value.disabled,
        },
      };
    }
  }
}

export function mapTeaserToTeaserInput(
  teaser: Teaser | null | undefined
): TeaserInput | null {
  switch (teaser?.type) {
    case TeaserType.Article:
      return {
        article: {
          imageID: teaser.image?.id,
          preTitle: teaser.preTitle || undefined,
          title: teaser.title || undefined,
          lead: teaser.lead || undefined,
          articleID: teaser.article?.id,
        },
      };

    case TeaserType.Page:
      return {
        page: {
          imageID: teaser.image?.id,
          preTitle: teaser.preTitle || undefined,
          title: teaser.title || undefined,
          lead: teaser.lead || undefined,
          pageID: teaser.page?.id,
        },
      };

    case TeaserType.Event:
      return {
        event: {
          imageID: teaser.image?.id,
          preTitle: teaser.preTitle || undefined,
          title: teaser.title || undefined,
          lead: teaser.lead || undefined,
          eventID: teaser.event?.id,
        },
      };

    case TeaserType.Custom:
      return {
        custom: {
          imageID: teaser.image?.id,
          preTitle: teaser.preTitle || undefined,
          title: teaser.title || undefined,
          lead: teaser.lead || undefined,
          contentUrl: teaser.contentUrl || undefined,
          openInNewTab: teaser.openInNewTab ?? false,
          properties: teaser.properties || [],
        },
      };
  }

  return null;
}

export function blockForQueryBlock(
  block: FullBlockFragment | null
): BlockValue {
  const mapped = mapQueryBlockToBlockValue(block);
  const base = block as {
    timing?: BlockTimingInput | null;
    shouldDisplay?: boolean | null;
  } | null;

  return {
    ...mapped,
    value: {
      ...mapped.value,
      timing: base?.timing ?? null,
      shouldDisplay: base?.shouldDisplay ?? true,
    },
  } as BlockValue;
}

function mapQueryBlockToBlockValue(
  block: FullBlockFragment | null
): BlockValue {
  const key: string = nanoid();

  switch (block?.__typename) {
    case 'ImageBlock':
      return {
        key,
        type: EditorBlockType.Image,
        value: {
          disabled: block.disabled,
          blockStyle: block.blockStyle,
          caption: block.caption ?? '',
          linkUrl: block.linkUrl ?? '',
          image: block.image ? block.image : null,
        },
      };

    case 'ImageGalleryBlock':
      return {
        key,
        type: EditorBlockType.ImageGallery,
        value: {
          disabled: block.disabled,
          blockStyle: block.blockStyle,
          images: block.images.map(({ image, caption }) => ({
            image: image ?? null,
            caption: caption ?? '',
          })),
        },
      };

    case 'ListicleBlock':
      return {
        key,
        type: EditorBlockType.Listicle,
        value: {
          disabled: block.disabled,
          blockStyle: block.blockStyle,
          items: block.items.map(({ title, richText, image }) => ({
            id: nanoid(),
            value: {
              title,
              image: image ?? null,
              richText,
            },
          })),
        },
      };

    case 'TitleBlock': {
      return {
        key,
        type: EditorBlockType.Title,
        value: {
          disabled: block.disabled,
          blockStyle: block.blockStyle,
          preTitle: block.preTitle ?? '',
          title: block.title ?? '',
          lead: block.lead ?? '',
        },
      };
    }

    case 'RichTextBlock':
      return {
        key,
        type: EditorBlockType.RichText,
        value: {
          disabled: block.disabled,
          blockStyle: block.blockStyle,
          richText: block.richText,
        },
      };

    case 'QuoteBlock':
      return {
        key,
        type: EditorBlockType.Quote,
        value: {
          disabled: block.disabled,
          blockStyle: block.blockStyle,
          quote: block.quote ?? '',
          author: block.author ?? '',
          image: block.image ?? null,
        },
      };

    case 'FacebookPostBlock':
      return {
        key,
        type: EditorBlockType.Embed,
        value: {
          disabled: block.disabled,
          blockStyle: block.blockStyle,
          type: EmbedType.FacebookPost,
          userID: block.userID,
          postID: block.postID,
        },
      };

    case 'FacebookVideoBlock':
      return {
        key,
        type: EditorBlockType.Embed,
        value: {
          disabled: block.disabled,
          blockStyle: block.blockStyle,
          type: EmbedType.FacebookVideo,
          userID: block.userID,
          videoID: block.videoID,
        },
      };

    case 'StreamableVideoBlock':
      return {
        key,
        type: EditorBlockType.Embed,
        value: {
          disabled: block.disabled,
          blockStyle: block.blockStyle,
          type: EmbedType.StreamableVideo,
          videoID: block.videoID,
        },
      };

    case 'InstagramPostBlock':
      return {
        key,
        type: EditorBlockType.Embed,
        value: {
          disabled: block.disabled,
          blockStyle: block.blockStyle,
          type: EmbedType.InstagramPost,
          postID: block.postID,
        },
      };

    case 'TwitterTweetBlock':
      return {
        key,
        type: EditorBlockType.Embed,
        value: {
          disabled: block.disabled,
          blockStyle: block.blockStyle,
          type: EmbedType.TwitterTweet,
          userID: block.userID,
          tweetID: block.tweetID,
        },
      };

    case 'VimeoVideoBlock':
      return {
        key,
        type: EditorBlockType.Embed,
        value: {
          disabled: block.disabled,
          blockStyle: block.blockStyle,
          type: EmbedType.VimeoVideo,
          videoID: block.videoID,
        },
      };

    case 'YouTubeVideoBlock':
      return {
        key,
        type: EditorBlockType.Embed,
        value: {
          disabled: block.disabled,
          blockStyle: block.blockStyle,
          type: EmbedType.YouTubeVideo,
          videoID: block.videoID,
        },
      };

    case 'SoundCloudTrackBlock':
      return {
        key,
        type: EditorBlockType.Embed,
        value: {
          disabled: block.disabled,
          blockStyle: block.blockStyle,
          type: EmbedType.SoundCloudTrack,
          trackID: block.trackID,
        },
      };

    case 'PolisConversationBlock':
      return {
        key,
        type: EditorBlockType.Embed,
        value: {
          disabled: block.disabled,
          blockStyle: block.blockStyle,
          type: EmbedType.PolisConversation,
          conversationID: block.conversationID,
        },
      };

    case 'TikTokVideoBlock':
      return {
        key,
        type: EditorBlockType.Embed,
        value: {
          disabled: block.disabled,
          blockStyle: block.blockStyle,
          type: EmbedType.TikTokVideo,
          videoID: block.videoID,
          userID: block.userID,
        },
      };

    case 'BildwurfAdBlock':
      return {
        key,
        type: EditorBlockType.Embed,
        value: {
          disabled: block.disabled,
          blockStyle: block.blockStyle,
          type: EmbedType.BildwurfAd,
          zoneID: block.zoneID,
        },
      };

    case 'IFrameBlock':
      return {
        key,
        type: EditorBlockType.Embed,
        value: {
          disabled: block.disabled,
          blockStyle: block.blockStyle,
          type: EmbedType.Other,
          url: block.url ?? undefined,
          title: block.title ?? undefined,
          width: block.width ?? undefined,
          height: block.height ?? undefined,
          styleCustom: block.styleCustom ?? undefined,
          sandbox: block.sandbox ?? undefined,
        },
      };

    case 'HTMLBlock':
      return {
        key,
        type: EditorBlockType.Html,
        value: {
          disabled: block.disabled,
          blockStyle: block.blockStyle,
          html: block.html ?? '',
        },
      };

    case 'SubscribeBlock':
      return {
        key,
        type: EditorBlockType.Subscribe,
        value: {
          disabled: block.disabled,
          blockStyle: block.blockStyle,
          fields: block.fields ?? [],
          showGoodies: block.showGoodies ?? false,
          showDiscountCodes: block.showDiscountCodes ?? false,
          goodieMinValue: block.goodieMinValue ?? null,
          goodieMinValueAppliesToUpgrade:
            block.goodieMinValueAppliesToUpgrade ?? false,
          hideRepeatGoodieOnUpgrade: block.hideRepeatGoodieOnUpgrade ?? false,
          memberPlanIds: block.memberPlanIds ?? [],
          periodicityDisplay: block.periodicityDisplay,
          memberPlanRenderSettings: block.memberPlanRenderSettings,
          showGiftCodeRedemption: block.showGiftCodeRedemption ?? false,
          giftCodeRedemptionPageId: block.giftCodeRedemptionPageId ?? null,
          giftCodeRedemptionLinkText: block.giftCodeRedemptionLinkText ?? null,
        },
      };

    case 'RedeemGiftCodeBlock':
      return {
        key,
        type: EditorBlockType.RedeemGiftCode,
        value: {
          disabled: block.disabled,
          blockStyle: block.blockStyle,
          fields: block.fields ?? [],
        },
      };

    case 'GiftCodeOffersBlock':
      return {
        key,
        type: EditorBlockType.GiftCodeOffers,
        value: {
          disabled: block.disabled,
          blockStyle: block.blockStyle,
          fields: block.fields ?? [],
          giftCodeOfferIds: block.giftCodeOfferIds ?? [],
          defaultGiftCodeOfferId: block.defaultGiftCodeOfferId ?? null,
          showDiscountCodes: block.showDiscountCodes ?? false,
          askRecipientName: block.askRecipientName ?? true,
        },
      };

    case 'MailchimpFormBlock':
      return {
        key,
        type: EditorBlockType.MailchimpForm,
        value: {
          disabled: block.disabled,
          blockStyle: block.blockStyle,
          syncProviderId: block.syncProviderId ?? null,
          listId: block.listId ?? null,
          interests: block.interests ?? [],
          autoFocus: block.autoFocus ?? true,
          doubleOptIn: block.doubleOptIn ?? null,
          buttonColor: block.buttonColor ?? null,
          buttonFontColor: block.buttonFontColor ?? null,
          submitButtonLabel: block.submitButtonLabel ?? null,
          successUrl: block.successUrl ?? null,
          steps: (block.steps ?? []).map(step => ({
            skipIfFieldsFilled: step.skipIfFieldsFilled ?? [],
            skipIfInterestsFilled: step.skipIfInterestsFilled ?? [],
            showIfInterestsFilled: step.showIfInterestsFilled ?? [],
            inputs: (step.inputs ?? []).map(input => ({
              inputType: input.inputType ?? null,
              name: input.name ?? null,
              label: input.label ?? null,
              description: input.description ?? null,
              required: input.required ?? null,
              urlParam: input.urlParam ?? null,
              defaultValue: input.defaultValue ?? null,
              value: input.value ?? null,
              optionsLayout:
                input.optionsLayout ?? MailchimpFormOptionsLayout.List,
              options: (input.options ?? []).map(option => ({
                id: option.id,
                name: option.name,
                description: option.description ?? null,
                image: option.image ?? null,
              })),
            })),
          })),
          successPage:
            block.successPage ?
              {
                description: block.successPage.description ?? null,
                options: (block.successPage.options ?? []).map(option => ({
                  label: option.label,
                  background: option.background,
                  url: option.url,
                  mergeFieldName: option.mergeFieldName ?? null,
                  mergeFieldValue: option.mergeFieldValue ?? null,
                })),
              }
            : null,
        },
      };

    case 'TeaserListBlock':
      return {
        key,
        type: EditorBlockType.TeaserList,
        value: {
          title: block.title,
          disabled: block.disabled,
          blockStyle: block.blockStyle,
          filter: {
            ...block.filter,
            where: block.filter.where as TeaserWhereInput | null | undefined,
          },
          skip: block.skip ?? 0,
          take: block.take ?? 6,
          sort: block.sort,
          teaserType: block.teaserType ?? TeaserType.Article,
          teasers: block.teasers.map((rawTeaser, index) => {
            const teaser = rawTeaser as
              FullTeaserFragmentWithTypename | null | undefined;

            return [
              `${index}`,
              {
                ...teaser,
                type:
                  teaser?.__typename === 'ArticleTeaser' ? TeaserType.Article
                  : teaser?.__typename === 'PageTeaser' ? TeaserType.Page
                  : teaser?.__typename === 'EventTeaser' ? TeaserType.Event
                  : TeaserType.Custom,
              } as Teaser,
            ];
          }),
        },
      };

    case 'TeaserGridFlexBlock':
      return {
        key,
        type: EditorBlockType.TeaserGridFlex,
        value: {
          title: block.title,
          disabled: block.disabled,
          blockStyle: block.blockStyle,
          flexTeasers: block?.flexTeasers.map(flexTeaser => ({
            teaser: mapTeaserToQueryTeaser(flexTeaser.teaser),
            alignment: {
              i: flexTeaser?.alignment.i ?? nanoid(),
              x: flexTeaser?.alignment.x ?? 1,
              y: flexTeaser?.alignment.y ?? 1,
              w: flexTeaser?.alignment.w ?? 1,
              h: flexTeaser?.alignment.h ?? 1,
              static: flexTeaser?.alignment.static ?? false,
            },
          })),
        },
      };

    case 'TeaserGridBlock':
      return {
        key,
        type:
          block.numColumns === 1 ?
            EditorBlockType.TeaserGrid1
          : EditorBlockType.TeaserGrid6,
        value: {
          title: block.title,
          disabled: block.disabled,
          blockStyle: block.blockStyle,
          numColumns: block.numColumns,
          teasers: block.teasers.map(teaser => [
            nanoid(),
            mapTeaserToQueryTeaser(teaser) as Teaser | null,
          ]) as Array<[string, Teaser | null]>,
        },
      };

    case 'TeaserSlotsBlock':
      return (() => {
        return {
          key,
          type: EditorBlockType.TeaserSlots,
          value: {
            title: block.title,
            disabled: block.disabled,
            blockStyle: block.blockStyle,
            slots: block.slots.map(({ teaser, type }) => ({
              type,
              teaser:
                !teaser ? null : (
                  ({
                    ...teaser,
                    type:
                      teaser?.__typename === 'ArticleTeaser' ?
                        TeaserType.Article
                      : teaser?.__typename === 'PageTeaser' ? TeaserType.Page
                      : teaser?.__typename === 'EventTeaser' ? TeaserType.Event
                      : TeaserType.Custom,
                  } as Teaser)
                ),
            })),
            autofillConfig: block.autofillConfig,
            autofillTeasers: block.autofillTeasers.map(mapTeaserToQueryTeaser),
            teasers: block.autofillTeasers.map(mapTeaserToQueryTeaser),
          },
        };
      })();

    case 'BreakBlock':
      return {
        key,
        type: EditorBlockType.LinkPageBreak,
        value: {
          disabled: block.disabled,
          blockStyle: block.blockStyle,
          text: block.text ?? '',
          linkText: block.linkText ?? '',
          linkURL: block.linkURL ?? '',
          richText: block.richText,
          linkTarget: block.linkTarget ?? '',
          hideButton: block.hideButton ?? false,
          image: block.image ?? undefined,
        },
      };

    case 'FlexBlock':
      return {
        key,
        type: EditorBlockType.FlexBlock,
        value: {
          disabled: block.disabled,
          blockStyle: block.blockStyle,
          blocks: block.blocks.map(({ alignment, block }) => ({
            alignment,
            block:
              block ?
                blockForQueryBlock(block as FullBlockFragment)
              : undefined,
          })),
        },
      };

    case 'BlockTemplateBlock':
      return {
        key,
        type: EditorBlockType.BlockTemplate,
        value: {
          disabled: block.disabled,
          blockStyle: block.blockStyle,
          template: block.template,
        },
      };

    case 'PollBlock':
      return {
        key,
        type: EditorBlockType.Poll,
        value: {
          disabled: block.disabled,
          blockStyle: block.blockStyle,
          poll: block.poll,
        },
      };

    case 'CrowdfundingBlock':
      return {
        key,
        type: EditorBlockType.Crowdfunding,
        value: {
          disabled: block.disabled,
          blockStyle: block.blockStyle,
          crowdfunding: block.crowdfunding,
        },
      };

    case 'EventBlock':
      return {
        key,
        type: EditorBlockType.Event,
        value: {
          disabled: block.disabled,
          blockStyle: block.blockStyle,
          filter: block.filter,
          events: block.events,
        },
      };

    case 'CommentBlock':
      return {
        key,
        type: EditorBlockType.Comment,
        value: {
          disabled: block.disabled,
          blockStyle: block.blockStyle,
          filter: block.filter,
          comments: block.comments,
        },
      };

    default: {
      throw new Error('Invalid Block');
    }
  }
}

const mapTeaserToQueryTeaser = (
  rawTeaser: FullTeaserFragment | null | undefined
): Teaser | null => {
  const teaser = rawTeaser as FullTeaserFragmentWithTypename | null | undefined;

  if (!teaser) {
    return null;
  }
  switch (teaser.__typename) {
    case 'ArticleTeaser':
      return teaser.article ?
          {
            type: TeaserType.Article,
            image: teaser.image ?? undefined,
            preTitle: teaser.preTitle ?? undefined,
            title: teaser.title ?? undefined,
            lead: teaser.lead ?? undefined,
            article: teaser.article,
          }
        : null;

    case 'PageTeaser':
      return teaser.page ?
          {
            type: TeaserType.Page,
            image: teaser.image ?? undefined,
            preTitle: teaser.preTitle ?? undefined,
            title: teaser.title ?? undefined,
            lead: teaser.lead ?? undefined,
            page: teaser.page,
          }
        : null;

    case 'EventTeaser':
      return teaser.event ?
          {
            type: TeaserType.Event,
            image: teaser.image ?? undefined,
            preTitle: teaser.preTitle ?? undefined,
            title: teaser.title ?? undefined,
            lead: teaser.lead ?? undefined,
            event: teaser.event,
          }
        : null;

    case 'CustomTeaser':
      return teaser ?
          {
            type: TeaserType.Custom,
            image: teaser.image ?? undefined,
            preTitle: teaser.preTitle ?? undefined,
            title: teaser.title ?? undefined,
            lead: teaser.lead ?? undefined,
            contentUrl: teaser.contentUrl ?? undefined,
            openInNewTab: teaser.openInNewTab ?? false,
            properties: teaser?.properties ?? undefined,
          }
        : null;

    default:
      return null;
  }
};
