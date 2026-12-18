import { css, GlobalStyles } from '@mui/material';

import hankenItalicCyrillicExt from './fonts/hanken-grotesk-italic-cyrillic-ext.woff2';
import hankenItalicLatin from './fonts/hanken-grotesk-italic-latin.woff2';
import hankenItalicLatinExt from './fonts/hanken-grotesk-italic-latin-ext.woff2';
import hankenItalicVietnamese from './fonts/hanken-grotesk-italic-vietnamese.woff2';
import hankenNormalCyrillicExt from './fonts/hanken-grotesk-normal-cyrillic-ext.woff2';
import hankenNormalLatin from './fonts/hanken-grotesk-normal-latin.woff2';
import hankenNormalLatinExt from './fonts/hanken-grotesk-normal-latin-ext.woff2';
import hankenNormalVietnamese from './fonts/hanken-grotesk-normal-vietnamese.woff2';
import merriweatherItalicCyrillic from './fonts/merriweather-italic-cyrillic.woff2';
import merriweatherItalicCyrillicExt from './fonts/merriweather-italic-cyrillic-ext.woff2';
import merriweatherItalicLatin from './fonts/merriweather-italic-latin.woff2';
import merriweatherItalicLatinExt from './fonts/merriweather-italic-latin-ext.woff2';
import merriweatherItalicVietnamese from './fonts/merriweather-italic-vietnamese.woff2';
import merriweatherNormalCyrillic from './fonts/merriweather-normal-cyrillic.woff2';
import merriweatherNormalCyrillicExt from './fonts/merriweather-normal-cyrillic-ext.woff2';
import merriweatherNormalLatin from './fonts/merriweather-normal-latin.woff2';
import merriweatherNormalLatinExt from './fonts/merriweather-normal-latin-ext.woff2';
import merriweatherNormalVietnamese from './fonts/merriweather-normal-vietnamese.woff2';

export const hankenGrotesk = {
  family: 'Hanken Grotesk',
  fallback: 'Hanken Grotesk Fallback',
};

export const merriweather = {
  family: 'Merriweather',
  fallback: 'Merriweather Fallback',
};

const RANGES = {
  cyrillicExt:
    'U+0460-052F, U+1C80-1C8A, U+20B4, U+2DE0-2DFF, U+A640-A69F, U+FE2E-FE2F',
  cyrillic: 'U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116',
  vietnamese:
    'U+0102-0103, U+0110-0111, U+0128-0129, U+0168-0169, U+01A0-01A1, U+01AF-01B0, U+0300-0301, U+0303-0304, U+0308-0309, U+0323, U+0329, U+1EA0-1EF9, U+20AB',
  latinExt:
    'U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF',
  latin:
    'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
};

type Face = [family: string, style: string, url: string, range: string];

const HANKEN_GROTESK: Face[] = [
  [hankenGrotesk.family, 'italic', hankenItalicCyrillicExt, RANGES.cyrillicExt],
  [hankenGrotesk.family, 'italic', hankenItalicVietnamese, RANGES.vietnamese],
  [hankenGrotesk.family, 'italic', hankenItalicLatinExt, RANGES.latinExt],
  [hankenGrotesk.family, 'italic', hankenItalicLatin, RANGES.latin],
  [hankenGrotesk.family, 'normal', hankenNormalCyrillicExt, RANGES.cyrillicExt],
  [hankenGrotesk.family, 'normal', hankenNormalVietnamese, RANGES.vietnamese],
  [hankenGrotesk.family, 'normal', hankenNormalLatinExt, RANGES.latinExt],
  [hankenGrotesk.family, 'normal', hankenNormalLatin, RANGES.latin],
];

const MERRIWEATHER: Face[] = [
  [
    merriweather.family,
    'italic',
    merriweatherItalicCyrillicExt,
    RANGES.cyrillicExt,
  ],
  [merriweather.family, 'italic', merriweatherItalicCyrillic, RANGES.cyrillic],
  [
    merriweather.family,
    'italic',
    merriweatherItalicVietnamese,
    RANGES.vietnamese,
  ],
  [merriweather.family, 'italic', merriweatherItalicLatinExt, RANGES.latinExt],
  [merriweather.family, 'italic', merriweatherItalicLatin, RANGES.latin],
  [
    merriweather.family,
    'normal',
    merriweatherNormalCyrillicExt,
    RANGES.cyrillicExt,
  ],
  [merriweather.family, 'normal', merriweatherNormalCyrillic, RANGES.cyrillic],
  [
    merriweather.family,
    'normal',
    merriweatherNormalVietnamese,
    RANGES.vietnamese,
  ],
  [merriweather.family, 'normal', merriweatherNormalLatinExt, RANGES.latinExt],
  [merriweather.family, 'normal', merriweatherNormalLatin, RANGES.latin],
];

const fontFace = ([family, style, url, range]: Face, weight: string) => `
  @font-face {
    font-family: '${family}';
    font-style: ${style};
    font-weight: ${weight};
    font-display: swap;
    src: url('${url}') format('woff2');
    unicode-range: ${range};
  }
`;

// Merriweather keeps next/font's discrete weights: a 300-900 range would render 500 and 600 where Next fell back to 400 and 700.
const MERRIWEATHER_WEIGHTS = ['300', '400', '700', '900'];

export const babanewsFontPreloads = [
  hankenNormalLatin,
  hankenItalicLatin,
  merriweatherNormalLatin,
  merriweatherItalicLatin,
];

export const BabanewsFontFaces = () => (
  <GlobalStyles
    styles={css`
      ${HANKEN_GROTESK.map(face => fontFace(face, '100 700')).join('')}
      ${MERRIWEATHER.flatMap(face =>
        MERRIWEATHER_WEIGHTS.map(weight => fontFace(face, weight))
      ).join('')}

      @font-face {
        font-family: '${hankenGrotesk.fallback}';
        src: local('Arial');
        ascent-override: 99.07%;
        descent-override: 30.02%;
        line-gap-override: 0%;
        size-adjust: 100.94%;
      }

      @font-face {
        font-family: '${merriweather.fallback}';
        src: local('Times New Roman');
        ascent-override: 80.59%;
        descent-override: 22.36%;
        line-gap-override: 0%;
        size-adjust: 122.09%;
      }
    `}
  />
);
