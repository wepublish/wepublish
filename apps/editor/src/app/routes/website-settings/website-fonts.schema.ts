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

const uploadedFont = z.object({
  name: z.string().min(1).meta({
    label: 'websiteSettings.fonts.name',
    placeholder: 'websiteSettings.fonts.namePlaceholder',
  }),
  weight: z.array(z.enum(FontWeight)),
  style: z.array(z.enum(FontStyle)),
  document: z
    .custom<FontDocument>(value => value != null, {
      error: 'websiteSettings.fonts.fileRequired',
    })
    .meta({ label: 'websiteSettings.fonts.file' }),
});

export const websiteFontsSchema = z.object({
  fonts: z.array(googleFont).meta({ label: 'websiteSettings.fonts.title' }),
  uploadedFonts: z
    .array(uploadedFont)
    .meta({ label: 'websiteSettings.fonts.title' }),
});
