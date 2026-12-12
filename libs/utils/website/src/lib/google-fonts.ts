import {
  FontStyle,
  FontWeight,
  WebsiteSettingsFragment,
} from '@wepublish/website/api';

export type GoogleFont = Pick<
  WebsiteSettingsFragment['fonts'][number],
  'name' | 'weight' | 'style'
> & { document?: { url: string } | null };

const fontWeightToNumber: Record<FontWeight, number> = {
  [FontWeight.Thin]: 100,
  [FontWeight.ExtraLight]: 200,
  [FontWeight.Light]: 300,
  [FontWeight.Regular]: 400,
  [FontWeight.Medium]: 500,
  [FontWeight.SemiBold]: 600,
  [FontWeight.Bold]: 700,
  [FontWeight.ExtraBold]: 800,
  [FontWeight.Black]: 900,
  [FontWeight.Variable]: 400,
};

export const googleFontsUrl = (fonts: GoogleFont[] | undefined) => {
  const families =
    fonts?.flatMap(font => {
      if (!font.name || font.document) {
        return [];
      }

      const fontName = font.name.replace(/ /g, '+');
      const supportsItalic = font.style.includes(FontStyle.Italic);
      const weights = new Set(
        font.weight.map(weight => fontWeightToNumber[weight])
      );
      const weightStr = Array.from(
        weights.values(),
        weight => `0,${weight}`
      ).join(';');
      const italicStr =
        supportsItalic ? `;${weightStr.replace(/0,/g, '1,')}` : '';

      return `family=${fontName}:ital,wght@${weightStr}${italicStr}`;
    }) ?? [];

  if (!families.length) {
    return undefined;
  }

  return `https://fonts.googleapis.com/css2?${families.join('&')}&display=swap`;
};

export const googleFontLinks = (fonts: GoogleFont[] | undefined) => {
  const href = googleFontsUrl(fonts);

  return href ?
      [
        { rel: 'preconnect', href: 'https://fonts.googleapis.com' },
        {
          rel: 'preconnect',
          href: 'https://fonts.gstatic.com',
          crossOrigin: 'anonymous' as const,
        },
        { rel: 'stylesheet', href },
      ]
    : [];
};

const cssString = (value: string) =>
  `"${value.replace(/["<\\\n]/g, char => `\\${char.charCodeAt(0).toString(16)} `)}"`;

export const customFontStyles = (fonts: GoogleFont[] | undefined) => {
  const faces =
    fonts?.flatMap(({ name, document, weight: [weight], style: [style] }) => {
      if (!name || !document) {
        return [];
      }

      const fontWeight =
        weight === FontWeight.Variable ?
          '100 900'
        : weight && fontWeightToNumber[weight];

      return `@font-face{font-family:${cssString(name)};src:url(${cssString(document.url)});${fontWeight ? `font-weight:${fontWeight};` : ''}${style ? `font-style:${style};` : ''}font-display:swap}`;
    }) ?? [];

  return faces.length ? [{ children: faces.join('') }] : [];
};
