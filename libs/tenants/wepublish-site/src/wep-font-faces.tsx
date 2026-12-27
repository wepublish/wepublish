import { css, GlobalStyles } from '@mui/material';

import archivoLatin from './fonts/archivo-latin.woff2';
import archivoLatinExt from './fonts/archivo-latin-ext.woff2';
import archivoVietnamese from './fonts/archivo-vietnamese.woff2';
import bricolageLatin from './fonts/bricolage-grotesque-latin.woff2';
import bricolageLatinExt from './fonts/bricolage-grotesque-latin-ext.woff2';
import bricolageVietnamese from './fonts/bricolage-grotesque-vietnamese.woff2';
import spaceMono400Latin from './fonts/space-mono-400-latin.woff2';
import spaceMono400LatinExt from './fonts/space-mono-400-latin-ext.woff2';
import spaceMono400Vietnamese from './fonts/space-mono-400-vietnamese.woff2';
import spaceMono700Latin from './fonts/space-mono-700-latin.woff2';
import spaceMono700LatinExt from './fonts/space-mono-700-latin-ext.woff2';
import spaceMono700Vietnamese from './fonts/space-mono-700-vietnamese.woff2';

const RANGES = {
  vietnamese:
    'U+0102-0103, U+0110-0111, U+0128-0129, U+0168-0169, U+01A0-01A1, U+01AF-01B0, U+0300-0301, U+0303-0304, U+0308-0309, U+0323, U+0329, U+1EA0-1EF9, U+20AB',
  latinExt:
    'U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF',
  latin:
    'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
};

const FACES: Array<
  [family: string, weight: string, url: string, range: string]
> = [
  ['Bricolage Grotesque', '200 800', bricolageVietnamese, RANGES.vietnamese],
  ['Bricolage Grotesque', '200 800', bricolageLatinExt, RANGES.latinExt],
  ['Bricolage Grotesque', '200 800', bricolageLatin, RANGES.latin],
  ['Archivo', '100 900', archivoVietnamese, RANGES.vietnamese],
  ['Archivo', '100 900', archivoLatinExt, RANGES.latinExt],
  ['Archivo', '100 900', archivoLatin, RANGES.latin],
  ['Space Mono', '400', spaceMono400Vietnamese, RANGES.vietnamese],
  ['Space Mono', '400', spaceMono400LatinExt, RANGES.latinExt],
  ['Space Mono', '400', spaceMono400Latin, RANGES.latin],
  ['Space Mono', '700', spaceMono700Vietnamese, RANGES.vietnamese],
  ['Space Mono', '700', spaceMono700LatinExt, RANGES.latinExt],
  ['Space Mono', '700', spaceMono700Latin, RANGES.latin],
];

// The Arial metrics next/font computed for each family, so the text does not jump when the face arrives.
const FALLBACKS: Array<
  [family: string, ascent: string, descent: string, sizeAdjust: string]
> = [
  ['Bricolage Grotesque', '88.21%', '25.61%', '105.43%'],
  ['Archivo', '88.96%', '21.28%', '98.70%'],
  ['Space Mono', '81.58%', '26.30%', '137.28%'],
];

const withFallback = (family: string) => `'${family}','${family} Fallback'`;

export const bricolageGrotesque = withFallback('Bricolage Grotesque');
export const archivo = withFallback('Archivo');
export const spaceMono = withFallback('Space Mono');

// The latin files next/font preloaded (subsets: ['latin']).
export const wepublishSiteFontPreloads = [
  bricolageLatin,
  archivoLatin,
  spaceMono400Latin,
  spaceMono700Latin,
];

export const WepFontFaces = () => (
  <GlobalStyles
    styles={css`
      ${FACES.map(
        ([family, weight, url, range]) => `
          @font-face {
            font-family: '${family}';
            font-style: normal;
            font-weight: ${weight};
            font-display: swap;
            src: url('${url}') format('woff2');
            unicode-range: ${range};
          }
        `
      ).join('')}

      ${FALLBACKS.map(
        ([family, ascent, descent, sizeAdjust]) => `
          @font-face {
            font-family: '${family} Fallback';
            src: local('Arial');
            ascent-override: ${ascent};
            descent-override: ${descent};
            line-gap-override: 0%;
            size-adjust: ${sizeAdjust};
          }
        `
      ).join('')}
    `}
  />
);
