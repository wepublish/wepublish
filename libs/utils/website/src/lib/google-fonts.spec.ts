import { FontStyle, FontWeight } from '@wepublish/website/api';

import {
  customFontStyles,
  googleFontLinks,
  googleFontsUrl,
} from './google-fonts';

const houseSans = {
  name: 'House Sans',
  weight: [FontWeight.Regular],
  style: [FontStyle.Normal],
  document: { url: 'https://media.example/document/doc-1/house-sans.woff2' },
};

const roboto = {
  name: 'Roboto',
  weight: [FontWeight.Regular],
  style: [FontStyle.Normal],
};

describe('googleFontsUrl', () => {
  it('returns nothing without fonts', () => {
    expect(googleFontsUrl([])).toBeUndefined();
    expect(googleFontsUrl(undefined)).toBeUndefined();
  });

  it('requests every weight of every named font', () => {
    expect(
      googleFontsUrl([
        {
          name: 'League Spartan',
          weight: [FontWeight.Regular, FontWeight.Bold],
          style: [FontStyle.Normal],
        },
        { name: '', weight: [FontWeight.Regular], style: [FontStyle.Normal] },
        {
          name: 'Roboto',
          weight: [FontWeight.Light, FontWeight.Variable, FontWeight.Regular],
          style: [FontStyle.Normal, FontStyle.Italic],
        },
      ])
    ).toBe(
      'https://fonts.googleapis.com/css2?family=League+Spartan:ital,wght@0,400;0,700&family=Roboto:ital,wght@0,300;0,400;1,300;1,400&display=swap'
    );
  });

  it('leaves uploaded fonts to their own file', () => {
    expect(googleFontsUrl([houseSans, roboto])).toBe(
      'https://fonts.googleapis.com/css2?family=Roboto:ital,wght@0,400&display=swap'
    );
    expect(googleFontsUrl([houseSans])).toBeUndefined();
  });
});

describe('googleFontLinks', () => {
  it('preconnects to Google and loads the stylesheet', () => {
    expect(googleFontLinks([roboto])).toEqual([
      { rel: 'preconnect', href: 'https://fonts.googleapis.com' },
      {
        rel: 'preconnect',
        href: 'https://fonts.gstatic.com',
        crossOrigin: 'anonymous',
      },
      {
        rel: 'stylesheet',
        href: 'https://fonts.googleapis.com/css2?family=Roboto:ital,wght@0,400&display=swap',
      },
    ]);
  });

  it('adds nothing without a Google font', () => {
    expect(googleFontLinks([houseSans])).toEqual([]);
    expect(googleFontLinks(undefined)).toEqual([]);
  });
});

describe('customFontStyles', () => {
  it('declares a font face for every uploaded font', () => {
    expect(customFontStyles([roboto, houseSans])).toEqual([
      {
        children:
          '@font-face{font-family:"House Sans";src:url("https://media.example/document/doc-1/house-sans.woff2");font-weight:400;font-style:normal;font-display:swap}',
      },
    ]);
  });

  it('declares one face per file, with its own weight and style', () => {
    const [style] = customFontStyles([
      houseSans,
      {
        name: 'House Sans',
        weight: [FontWeight.Bold],
        style: [FontStyle.Italic],
        document: { url: 'https://media.example/bold-italic.woff2' },
      },
      {
        name: 'House Variable',
        weight: [FontWeight.Variable],
        style: [],
        document: { url: 'https://media.example/variable.woff2' },
      },
    ]);

    expect(style.children).toBe(
      '@font-face{font-family:"House Sans";src:url("https://media.example/document/doc-1/house-sans.woff2");font-weight:400;font-style:normal;font-display:swap}' +
        '@font-face{font-family:"House Sans";src:url("https://media.example/bold-italic.woff2");font-weight:700;font-style:italic;font-display:swap}' +
        '@font-face{font-family:"House Variable";src:url("https://media.example/variable.woff2");font-weight:100 900;font-display:swap}'
    );
  });

  it('adds nothing without an uploaded font', () => {
    expect(customFontStyles([roboto])).toEqual([]);
    expect(customFontStyles(undefined)).toEqual([]);
  });

  it('cannot be broken out of by a font name or url', () => {
    const [style] = customFontStyles([
      {
        ...houseSans,
        name: 'Evil"}</style><script>',
        document: { url: 'https://media.example/a")\\' },
      },
    ]);

    expect(style.children).toBe(
      '@font-face{font-family:"Evil\\22 }\\3c /style>\\3c script>";src:url("https://media.example/a\\22 )\\5c ");font-weight:400;font-style:normal;font-display:swap}'
    );
  });
});
