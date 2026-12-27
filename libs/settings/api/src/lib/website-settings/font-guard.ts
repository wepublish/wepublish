import { BadRequestException } from '@nestjs/common';
import {
  googleFontFaces,
  googleFontFamily,
  similarGoogleFonts,
} from '@wepublish/utils/google-fonts';
import { FontStyle, FontWeight } from './website-settings.model';

type FontInput = {
  name: string;
  weight: (FontWeight | string)[];
  style: (FontStyle | string)[];
  documentId?: string | null;
};

const SEND =
  'Send a Google font by its exact name as on fonts.google.com, e.g. "Playfair Display", with weights and styles it has; any other font needs an uploaded font file.';

const refuse = (message: string): never => {
  throw new BadRequestException(`${message} ${SEND}`);
};

const quoted = (names: string[]) => names.map(name => JSON.stringify(name));

const weightNumber = (weight: unknown) =>
  weight === FontWeight.Variable ? FontWeight.Regular
  : typeof weight === 'string' ?
    (FontWeight[weight as keyof typeof FontWeight] ?? weight)
  : weight;

const weightNames = (weights: unknown[]) =>
  weights.map(weight => FontWeight[weightNumber(weight) as number]).join(', ');

const sameValues = (a: unknown[], b: unknown[]) =>
  a.length === b.length && a.every(value => b.includes(value));

const isFont = (font: unknown): font is FontInput =>
  !!font &&
  typeof font === 'object' &&
  Array.isArray((font as FontInput).weight) &&
  Array.isArray((font as FontInput).style);

const isStored = (font: FontInput, stored: unknown) =>
  isFont(stored) &&
  !stored.documentId &&
  stored.name === font.name &&
  sameValues(font.weight.map(weightNumber), stored.weight.map(weightNumber)) &&
  sameValues(font.style, stored.style);

function checkGoogleFont({ name, weight, style }: FontInput) {
  const family = googleFontFamily(name);

  if (family !== name) {
    const similar = family ? [family] : similarGoogleFonts(name);

    refuse(
      `fonts: ${JSON.stringify(name)} is not a Google font.${similar.length ? ` Similar: ${quoted(similar).join(', ')}.` : ''}`
    );
  }

  const faces = googleFontFaces(name);

  if (!faces) {
    return;
  }

  if (!weight.length) {
    refuse(
      `fonts: ${JSON.stringify(name)} needs at least one weight; without, the website loads none of its Google fonts.`
    );
  }

  const missing = weight.filter(
    value => !faces.weights.includes(weightNumber(value) as number)
  );

  if (missing.length) {
    refuse(
      `fonts: ${JSON.stringify(name)} has no weight ${weightNames(missing)}; it has ${weightNames(faces.weights)}.`
    );
  }

  for (const [wanted, offered] of [
    [FontStyle.normal, faces.normal],
    [FontStyle.italic, faces.italic],
  ] as const) {
    if (style.includes(wanted) && !offered) {
      refuse(`fonts: ${JSON.stringify(name)} has no ${wanted}.`);
    }
  }
}

export function assertFonts(fonts: FontInput[], stored: unknown) {
  const storedFonts = Array.isArray(stored) ? stored : [];

  for (const font of fonts) {
    if (font.documentId || storedFonts.some(old => isStored(font, old))) {
      continue;
    }

    checkGoogleFont(font);
  }
}
