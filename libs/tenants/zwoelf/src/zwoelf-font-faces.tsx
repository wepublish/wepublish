import { css, GlobalStyles } from '@mui/material';

import italicCyrillicExt from './fonts/hanken-grotesk-italic-cyrillic-ext.woff2';
import italicLatin from './fonts/hanken-grotesk-italic-latin.woff2';
import italicLatinExt from './fonts/hanken-grotesk-italic-latin-ext.woff2';
import italicVietnamese from './fonts/hanken-grotesk-italic-vietnamese.woff2';
import normalCyrillicExt from './fonts/hanken-grotesk-normal-cyrillic-ext.woff2';
import normalLatin from './fonts/hanken-grotesk-normal-latin.woff2';
import normalLatinExt from './fonts/hanken-grotesk-normal-latin-ext.woff2';
import normalVietnamese from './fonts/hanken-grotesk-normal-vietnamese.woff2';

export const hankenGrotesk = {
  family: 'Hanken Grotesk',
  fallback: 'Hanken Grotesk Fallback',
};

// The ranges Google Fonts cuts the family into; a browser only fetches the
// files a page has characters for.
const RANGES = {
  cyrillicExt:
    'U+0460-052F, U+1C80-1C8A, U+20B4, U+2DE0-2DFF, U+A640-A69F, U+FE2E-FE2F',
  vietnamese:
    'U+0102-0103, U+0110-0111, U+0128-0129, U+0168-0169, U+01A0-01A1, U+01AF-01B0, U+0300-0301, U+0303-0304, U+0308-0309, U+0323, U+0329, U+1EA0-1EF9, U+20AB',
  latinExt:
    'U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C0, U+2113, U+2C60-2C7F, U+A720-A7FF',
  latin:
    'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
};

const FACES: Array<[style: string, url: string, range: string]> = [
  ['italic', italicCyrillicExt, RANGES.cyrillicExt],
  ['italic', italicVietnamese, RANGES.vietnamese],
  ['italic', italicLatinExt, RANGES.latinExt],
  ['italic', italicLatin, RANGES.latin],
  ['normal', normalCyrillicExt, RANGES.cyrillicExt],
  ['normal', normalVietnamese, RANGES.vietnamese],
  ['normal', normalLatinExt, RANGES.latinExt],
  ['normal', normalLatin, RANGES.latin],
];

/** For `<link rel="preload" as="font">` in the document head. */
export const hankenGroteskPreloads = [normalLatin, italicLatin];

/**
 * Hanken Grotesk, served by the site itself. These are the files and the
 * fallback metrics `next/font/google` produced for the Next app: the variable
 * font (weights 100–700 as the theme asked for), and an Arial-based fallback
 * sized to match, so the text does not jump when the face arrives. No reader's
 * browser is sent to Google for it.
 *
 * The files are imported, not addressed with `import.meta.url` — see
 * tanstack-start-migration.md §6.17.
 */
export const ZwoelfFontFaces = () => (
  <GlobalStyles
    styles={css`
      ${FACES.map(
        ([style, url, range]) => `
          @font-face {
            font-family: '${hankenGrotesk.family}';
            font-style: ${style};
            font-weight: 100 700;
            font-display: swap;
            src: url(${url}) format('woff2');
            unicode-range: ${range};
          }
        `
      ).join('')}

      @font-face {
        font-family: '${hankenGrotesk.fallback}';
        src: local('Arial');
        ascent-override: 99.07%;
        descent-override: 30.02%;
        line-gap-override: 0%;
        size-adjust: 100.94%;
      }
    `}
  />
);
