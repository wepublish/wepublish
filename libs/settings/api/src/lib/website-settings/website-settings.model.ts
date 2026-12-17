import {
  ObjectType,
  ArgsType,
  Field,
  OmitType,
  InputType,
  registerEnumType,
} from '@nestjs/graphql';
import { GraphQLJSONObject } from 'graphql-type-json';
import { type Theme } from '@mui/material';

@ObjectType()
export class KeyEnabled {
  @Field()
  enabled!: boolean;
  @Field({ nullable: true })
  key?: string;
}

@InputType()
export class KeyEnabledInput extends OmitType(
  KeyEnabled,
  [] as const,
  InputType
) {}

@ObjectType()
export class UmamiAnalytics extends KeyEnabled {
  @Field(() => [String], {
    description:
      'Search params removed from the url and referrer before they are sent to Umami.',
  })
  excludedSearchParams!: string[];
}

@InputType()
export class UmamiAnalyticsInput extends KeyEnabledInput {
  @Field(() => [String], { nullable: true })
  excludedSearchParams?: string[];
}

@ObjectType()
export class WebsiteAnalytics {
  @Field(() => KeyEnabled)
  googleAnalytics!: KeyEnabled;
  @Field(() => KeyEnabled)
  googleTagManager!: KeyEnabled;
  @Field(() => KeyEnabled)
  plausible!: KeyEnabled;
  @Field(() => KeyEnabled)
  piwik!: KeyEnabled;
  @Field(() => UmamiAnalytics)
  umami!: UmamiAnalytics;
}

@InputType()
export class WebsiteAnalyticsInput {
  @Field(() => KeyEnabledInput)
  googleAnalytics!: KeyEnabledInput;
  @Field(() => KeyEnabledInput)
  googleTagManager!: KeyEnabledInput;
  @Field(() => KeyEnabledInput)
  plausible!: KeyEnabledInput;
  @Field(() => KeyEnabledInput)
  piwik!: KeyEnabledInput;
  @Field(() => UmamiAnalyticsInput)
  umami!: UmamiAnalyticsInput;
}

@ObjectType()
export class WebsiteAds {
  @Field(() => KeyEnabled)
  sparkLoop!: KeyEnabled;
}

@InputType()
export class WebsiteAdsInput {
  @Field(() => KeyEnabledInput)
  sparkLoop!: KeyEnabledInput;
}

export enum FontWeight {
  Thin = 100,
  ExtraLight = 200,
  Light = 300,
  Regular = 400,
  Medium = 500,
  SemiBold = 600,
  Bold = 700,
  ExtraBold = 800,
  Black = 900,
  Variable = 'Variable',
}

registerEnumType(FontWeight, {
  name: 'FontWeight',
});

export enum FontStyle {
  normal = 'normal',
  italic = 'italic',
}

registerEnumType(FontStyle, {
  name: 'FontStyle',
});

@ObjectType()
export class WebsiteRemoteFont {
  @Field({
    description:
      'A Google font by its exact name as on fonts.google.com, e.g. "Playfair Display"; an uploaded font by any name.',
  })
  name!: string;

  @Field(() => [FontWeight], {
    description:
      'The weights the website loads, at least one; a Google font only weights it has.',
  })
  weight!: FontWeight[];

  @Field(() => [FontStyle], {
    description:
      'The styles the website loads: normal, italic or both; a Google font only styles it has.',
  })
  style!: FontStyle[];

  @Field(() => String, {
    nullable: true,
    description: 'The uploaded font file; without one it is a Google font.',
  })
  documentId?: string | null;
}

@InputType()
export class WebsiteRemoteFontInput extends OmitType(
  WebsiteRemoteFont,
  [] as const,
  InputType
) {}

@ObjectType()
export class WebsiteSettings {
  @Field(() => WebsiteAnalytics)
  analytics!: WebsiteAnalytics;

  @Field(() => WebsiteAds)
  ads!: WebsiteAds;

  @Field(() => GraphQLJSONObject, {
    description:
      'Colors and fonts of the website, as MUI theme options: palette (primary, secondary, accent, info, success, warning, error with main, light, dark, contrastText; background.default and paper; text.primary; divider) and typography (allVariants for all text, h1–h6, body1, body2, caption, teaser…, banner…, block…). Colors are #hex, e.g. #006400; paper is the background of cards and boxes. A fontFamily must name one of fonts. Palette and typography are sent together. A website with its design in code may use only part of it.',
  })
  theme!: Theme;

  @Field(() => [WebsiteRemoteFont])
  fonts!: WebsiteRemoteFont[];
}

@ArgsType()
export class UpdateWebsiteSettingsInput {
  @Field(() => WebsiteAnalyticsInput, {
    nullable: true,
    description: 'Left out: unchanged. A key left out stays; null removes it.',
  })
  analytics?: WebsiteAnalyticsInput;
  @Field(() => WebsiteAdsInput, {
    nullable: true,
    description: 'Left out: unchanged. A key left out stays; null removes it.',
  })
  ads?: WebsiteAdsInput;
  @Field(() => GraphQLJSONObject, {
    nullable: true,
    description:
      'Replaces the whole theme: read it first and send palette and typography together, colors as #hex.',
  })
  theme?: Theme;
  @Field(() => [WebsiteRemoteFontInput], {
    nullable: true,
    description:
      'Replaces the whole list, uploaded fonts too: read it first and send all of it.',
  })
  fonts?: WebsiteRemoteFontInput[];
}
