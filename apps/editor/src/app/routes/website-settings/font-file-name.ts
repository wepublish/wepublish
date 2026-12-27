import { FontStyle, FontWeight } from '@wepublish/editor/api';

const weightPatterns: [RegExp, FontWeight][] = [
  [/(extra|ultra)[-_ ]?light/i, FontWeight.ExtraLight],
  [/(semi|demi)[-_ ]?bold/i, FontWeight.SemiBold],
  [/(extra|ultra)[-_ ]?bold/i, FontWeight.ExtraBold],
  [/thin|hairline/i, FontWeight.Thin],
  [/light/i, FontWeight.Light],
  [/medium/i, FontWeight.Medium],
  [/black|heavy/i, FontWeight.Black],
  [/bold/i, FontWeight.Bold],
  [/variable/i, FontWeight.Variable],
];

const faceWord =
  '(?:(?:Extra|Ultra|Semi|Demi)[-_ ]?)?(?:Thin|Hairline|Light|Regular|Book|Normal|Medium|Bold|Black|Heavy|Italic|Oblique|Variable)';

const trailingFaceWord = new RegExp(
  `(?:[-_ ]+(?:${faceWord}|${faceWord.toLowerCase()})|(?<=[a-z0-9])${faceWord})$`
);

export const fontFaceOfFilename = (filename: string) => ({
  weight:
    weightPatterns.find(([pattern]) => pattern.test(filename))?.[1] ??
    FontWeight.Regular,
  style: /italic|oblique/i.test(filename) ? FontStyle.Italic : FontStyle.Normal,
});

export function fontFamilyOfFilename(filename: string) {
  let family = filename;

  while (trailingFaceWord.test(family)) {
    family = family.replace(trailingFaceWord, '');
  }

  return family || filename;
}
