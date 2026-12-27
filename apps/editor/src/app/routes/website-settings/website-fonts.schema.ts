import { FontStyle, FontWeight } from '@wepublish/editor/api';
import { z } from 'zod/v4';

export type FontDocument = {
  id: string;
  filename?: string | null;
  extension: string;
  url: string;
};

const googleFont = z.object({
  name: z.string().min(1).meta({
    label: 'websiteSettings.fonts.font',
    placeholder: 'websiteSettings.fonts.searchPlaceholder',
  }),
  weight: z.array(z.enum(FontWeight)),
  style: z.array(z.enum(FontStyle)),
});

const fontFile = z.object({
  document: z
    .custom<FontDocument>(value => value != null, {
      error: 'websiteSettings.fonts.fileRequired',
    })
    .meta({ label: 'websiteSettings.fonts.file' }),
  weight: z
    .enum([
      FontWeight.Thin,
      FontWeight.ExtraLight,
      FontWeight.Light,
      FontWeight.Regular,
      FontWeight.Medium,
      FontWeight.SemiBold,
      FontWeight.Bold,
      FontWeight.ExtraBold,
      FontWeight.Black,
      FontWeight.Variable,
    ])
    .default(FontWeight.Regular)
    .meta({
      label: 'websiteSettings.fonts.weight',
      optionLabelPrefix: 'websiteSettings.fonts.weights.',
    }),
  style: z
    .enum([FontStyle.Normal, FontStyle.Italic])
    .default(FontStyle.Normal)
    .meta({
      label: 'websiteSettings.fonts.style',
      optionLabelPrefix: 'websiteSettings.fonts.styles.',
    }),
});

type FontFile = z.output<typeof fontFile>;

const uploadedFont = z.object({
  name: z.string().min(1).meta({
    label: 'websiteSettings.fonts.name',
    placeholder: 'websiteSettings.fonts.namePlaceholder',
  }),
  files: z
    .array(fontFile)
    .min(1, { error: 'websiteSettings.fonts.fileRequired' })
    .default(() => [
      {
        weight: FontWeight.Regular,
        style: FontStyle.Normal,
      } as FontFile,
    ])
    .meta({ label: 'websiteSettings.fonts.files' }),
});

export const websiteFontsSchema = z.object({
  fonts: z.array(googleFont).meta({ label: 'websiteSettings.fonts.title' }),
  uploadedFonts: z
    .array(uploadedFont)
    .meta({ label: 'websiteSettings.fonts.title' }),
});
