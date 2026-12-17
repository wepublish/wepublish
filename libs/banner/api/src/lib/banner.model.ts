import {
  ArgsType,
  Field,
  InputType,
  Int,
  ObjectType,
  OmitType,
  registerEnumType,
} from '@nestjs/graphql';
import { BannerAction, CreateBannerActionInput } from './banner-action.model';
import { Image } from '@wepublish/image/api';
import { LoginStatus } from '@prisma/client';

registerEnumType(LoginStatus, {
  name: 'LoginStatus',
  description:
    'Which readers see a banner. If several active banners fit a reader, the most specific status wins and ALL comes last.',
  valuesMap: {
    PAYWALL_BYPASSED: {
      description:
        'Readers with a paywall bypass (primaryBanner argument hasPaywallBypass: true). Wins over every other status.',
    },
    UNSUBSCRIBED: {
      description:
        'Readers without an active subscription, logged in or logged out. A logged-out reader gets a LOGGED_OUT banner first, a logged-in one gets UNSUBSCRIBED before LOGGED_IN.',
    },
    SUBSCRIBED: {
      description:
        'Logged-in readers with an active subscription. Wins over LOGGED_IN.',
    },
    LOGGED_IN: {
      description:
        'All logged-in readers, with or without a subscription. A fitting SUBSCRIBED or UNSUBSCRIBED banner wins over it.',
    },
    LOGGED_OUT: {
      description:
        'Readers who are not logged in. Wins over UNSUBSCRIBED for them.',
    },
    ALL: {
      description:
        'Every reader. Shown only when no banner with a more specific status fits.',
    },
  },
});

/*
This is only here to provide the interface for the "showOnPages" field
and can be removed when Pages are moved to APIv2
*/
@ObjectType()
export class PageModel {
  @Field()
  id!: string;
}

@InputType()
export class PageModelInput {
  @Field()
  id!: string;
}

@ObjectType()
export class Banner {
  @Field()
  id!: string;

  @Field()
  title!: string;

  @Field()
  text!: string;

  @Field({ nullable: true })
  cta?: string;

  @Field({ nullable: true })
  html?: string;

  @Field({ nullable: true })
  embedUrl?: string;

  @Field()
  active!: boolean;

  @Field()
  collapsible!: boolean;

  @Field(() => Int)
  delay!: number;

  @Field(() => Int)
  hideForMinutes!: number;

  @Field()
  showOnArticles!: boolean;

  @Field({ nullable: true })
  imageId?: string;

  @Field(() => Image, { nullable: true })
  image?: Image;

  @Field(() => [PageModel], { nullable: true })
  showOnPages?: PageModel[];

  @Field(() => LoginStatus)
  showForLoginStatus!: LoginStatus;

  @Field(() => [BannerAction], { nullable: true })
  actions?: BannerAction[];
}

@InputType()
export class CreateBannerInput extends OmitType(
  Banner,
  ['id', 'image', 'actions', 'showOnPages'],
  InputType
) {
  @Field(() => [CreateBannerActionInput], { nullable: true })
  actions?: CreateBannerActionInput[];

  @Field(() => [PageModelInput], { nullable: true })
  showOnPages?: PageModelInput[];
}

@InputType()
export class UpdateBannerInput extends OmitType(
  Banner,
  ['image', 'actions', 'showOnPages'],
  InputType
) {
  @Field({ description: 'ID of the banner to change.' })
  id!: string;

  @Field({
    nullable: true,
    description:
      'Call-to-action sentence shown above the buttons. Left out: stays as it is. null: removed.',
  })
  cta?: string;

  @Field({
    nullable: true,
    description:
      'Custom HTML shown instead of title, text, cta and buttons. Left out: stays as it is. null: removed.',
  })
  html?: string;

  @Field({
    nullable: true,
    description:
      'URL of a page embedded as an iframe instead of the banner content. Left out: stays as it is. null: removed.',
  })
  embedUrl?: string;

  @Field({
    nullable: true,
    description:
      'ID of the banner image. Left out or null: the image is removed. Send the current imageId to keep it.',
  })
  imageId?: string;

  @Field(() => [CreateBannerActionInput], {
    nullable: true,
    description:
      'Buttons of the banner. A sent list replaces all buttons; [] or null removes them all. Left out: the buttons stay as they are.',
  })
  actions?: CreateBannerActionInput[] | null;

  @Field(() => [PageModelInput], {
    nullable: true,
    description:
      'Pages the banner is shown on. A sent list replaces all pages; [] or null removes them all. Left out: the pages stay as they are.',
  })
  showOnPages?: PageModelInput[] | null;
}

export enum BannerDocumentType {
  PAGE,
  ARTICLE,
}

registerEnumType(BannerDocumentType, {
  name: 'BannerDocumentType',
});

@ArgsType()
export class PrimaryBannerArgs {
  @Field(() => BannerDocumentType)
  documentType!: BannerDocumentType;

  @Field()
  documentId!: string;

  @Field()
  loggedIn!: boolean;

  @Field()
  hasSubscription!: boolean;

  @Field()
  hasPaywallBypass!: boolean;
}
