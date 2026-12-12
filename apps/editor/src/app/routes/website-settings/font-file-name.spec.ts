import { FontStyle, FontWeight } from '@wepublish/editor/api';

import { fontFaceOfFilename, fontFamilyOfFilename } from './font-file-name';

describe('fontFaceOfFilename', () => {
  it.each([
    ['Gilroy-Regular', FontWeight.Regular, FontStyle.Normal],
    ['Gilroy', FontWeight.Regular, FontStyle.Normal],
    ['Gilroy-Thin', FontWeight.Thin, FontStyle.Normal],
    ['Gilroy-ExtraLight', FontWeight.ExtraLight, FontStyle.Normal],
    ['Gilroy-UltraLight', FontWeight.ExtraLight, FontStyle.Normal],
    ['Gilroy-Light', FontWeight.Light, FontStyle.Normal],
    ['Gilroy-Medium', FontWeight.Medium, FontStyle.Normal],
    ['Gilroy-SemiBold', FontWeight.SemiBold, FontStyle.Normal],
    ['Gilroy-Demi-Bold', FontWeight.SemiBold, FontStyle.Normal],
    ['Gilroy-Bold', FontWeight.Bold, FontStyle.Normal],
    ['Gilroy-ExtraBold', FontWeight.ExtraBold, FontStyle.Normal],
    ['Gilroy-Black', FontWeight.Black, FontStyle.Normal],
    ['Gilroy-Heavy', FontWeight.Black, FontStyle.Normal],
    ['Gilroy-BoldItalic', FontWeight.Bold, FontStyle.Italic],
    ['Gilroy-Italic', FontWeight.Regular, FontStyle.Italic],
    ['Gilroy-LightOblique', FontWeight.Light, FontStyle.Italic],
    ['Inter-Variable', FontWeight.Variable, FontStyle.Normal],
  ])('reads %s as %s %s', (filename, weight, style) => {
    expect(fontFaceOfFilename(filename)).toEqual({ weight, style });
  });
});

describe('fontFamilyOfFilename', () => {
  it.each([
    ['Gilroy-Bold', 'Gilroy'],
    ['Gilroy-ExtraBoldItalic', 'Gilroy'],
    ['Source_Sans_3-SemiBold', 'Source_Sans_3'],
    ['House Sans Light Italic', 'House Sans'],
    ['Gilroy', 'Gilroy'],
    ['Bold', 'Bold'],
  ])('reads the family of %s as %s', (filename, family) => {
    expect(fontFamilyOfFilename(filename)).toBe(family);
  });
});
