import { css, GlobalStyles } from '@mui/material';

import abcWhyteBold from './assets/fonts/abc-white/ABCWhyte-Bold.woff2';
import abcWhyteBoldItalic from './assets/fonts/abc-white/ABCWhyte-BoldItalic.woff2';
import abcWhyteBook from './assets/fonts/abc-white/ABCWhyte-Book.woff2';
import abcWhyteBookItalic from './assets/fonts/abc-white/ABCWhyte-BookItalic.woff2';
import abcWhyteLight from './assets/fonts/abc-white/ABCWhyte-Light.woff2';
import abcWhyteLightItalic from './assets/fonts/abc-white/ABCWhyte-LightItalic.woff2';
import abcWhyteMedium from './assets/fonts/abc-white/ABCWhyte-Medium.woff2';
import abcWhyteMediumItalic from './assets/fonts/abc-white/ABCWhyte-MediumItalic.woff2';
import abcWhyteRegular from './assets/fonts/abc-white/ABCWhyte-Regular.woff2';
import abcWhyteRegularItalic from './assets/fonts/abc-white/ABCWhyte-RegularItalic.woff2';
import abcWhyteSuper from './assets/fonts/abc-white/ABCWhyte-Super.woff2';
import abcWhyteSuperItalic from './assets/fonts/abc-white/ABCWhyte-SuperItalic.woff2';
import abcWhyteThin from './assets/fonts/abc-white/ABCWhyte-Thin.woff2';
import abcWhyteThinItalic from './assets/fonts/abc-white/ABCWhyte-ThinItalic.woff2';
import tiemposBold from './assets/fonts/tiempos/tiempos-text-web-bold.woff2';
import tiemposBoldItalic from './assets/fonts/tiempos/tiempos-text-web-bold-italic.woff2';
import tiemposMedium from './assets/fonts/tiempos/tiempos-text-web-medium.woff2';
import tiemposMediumItalic from './assets/fonts/tiempos/tiempos-text-web-medium-italic.woff2';
import tiemposRegular from './assets/fonts/tiempos/tiempos-text-web-regular.woff2';
import tiemposRegularItalic from './assets/fonts/tiempos/tiempos-text-web-regular-italic.woff2';
import tiemposSemibold from './assets/fonts/tiempos/tiempos-text-web-semibold.woff2';
import tiemposSemiboldItalic from './assets/fonts/tiempos/tiempos-text-web-semibold-italic.woff2';

type Face = [url: string, weight: number, style: 'normal' | 'italic'];

// The families and fallback metrics next/font/local generated for these files.
export const Tiempos = { style: { fontFamily: 'Tiempos,Tiempos Fallback' } };
export const ABCWhyte = { style: { fontFamily: 'ABCWhyte,ABCWhyte Fallback' } };

const TIEMPOS: Face[] = [
  [tiemposRegular, 400, 'normal'],
  [tiemposRegularItalic, 400, 'italic'],
  [tiemposMedium, 500, 'normal'],
  [tiemposMediumItalic, 500, 'italic'],
  [tiemposSemibold, 600, 'normal'],
  [tiemposSemiboldItalic, 600, 'italic'],
  [tiemposBold, 800, 'normal'],
  [tiemposBoldItalic, 800, 'italic'],
];

const ABC_WHYTE: Face[] = [
  [abcWhyteThin, 100, 'normal'],
  [abcWhyteThinItalic, 100, 'italic'],
  [abcWhyteLight, 200, 'normal'],
  [abcWhyteLightItalic, 200, 'italic'],
  [abcWhyteBook, 300, 'normal'],
  [abcWhyteBookItalic, 300, 'italic'],
  [abcWhyteRegular, 400, 'normal'],
  [abcWhyteRegularItalic, 400, 'italic'],
  [abcWhyteMedium, 500, 'normal'],
  [abcWhyteMediumItalic, 500, 'italic'],
  [abcWhyteBold, 800, 'normal'],
  [abcWhyteBoldItalic, 800, 'italic'],
  [abcWhyteSuper, 900, 'normal'],
  [abcWhyteSuperItalic, 900, 'italic'],
];

export const hauptstadtFontPreloads = [...TIEMPOS, ...ABC_WHYTE].map(
  ([url]) => url
);

const faces = (family: string, list: Face[]) =>
  list
    .map(
      ([url, weight, style]) => `
        @font-face {
          font-family: ${family};
          src: url(${url}) format('woff2');
          font-display: swap;
          font-weight: ${weight};
          font-style: ${style};
        }
      `
    )
    .join('');

export const HauptstadtFontFaces = () => (
  <GlobalStyles
    styles={css`
      ${faces('Tiempos', TIEMPOS)}

      @font-face {
        font-family: Tiempos Fallback;
        src: local('Arial');
        ascent-override: 100.46%;
        descent-override: 23.67%;
        line-gap-override: 0%;
        size-adjust: 105.61%;
      }

      ${faces('ABCWhyte', ABC_WHYTE)}

      @font-face {
        font-family: ABCWhyte Fallback;
        src: local('Arial');
        ascent-override: 101.25%;
        descent-override: 36.97%;
        line-gap-override: 0%;
        size-adjust: 104.4%;
      }
    `}
  />
);
