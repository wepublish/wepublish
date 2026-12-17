import fonts from './google-fonts.json';

export const GOOGLE_FONTS: Readonly<Record<string, readonly string[]>> = fonts;

const MAX_SIMILAR = 3;
const MAX_DISTANCE = 2;

const squeezed = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, '');

const words = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

const familyBySqueezed = new Map(
  Object.keys(GOOGLE_FONTS).map(family => [squeezed(family), family])
);

export const googleFontFamily = (name: string) =>
  familyBySqueezed.get(squeezed(name));

export const googleFontFaces = (family: string) => {
  const variants = GOOGLE_FONTS[family];

  if (!variants) {
    return undefined;
  }

  return {
    weights: [
      ...new Set(
        variants.map(variant =>
          Number(variant.replace(/italic|regular/, '') || 400)
        )
      ),
    ].sort((a, b) => a - b),
    normal: variants.some(variant => !variant.includes('italic')),
    italic: variants.some(variant => variant.includes('italic')),
  };
};

const distance = (from: string, to: string) => {
  let previous = Array.from({ length: to.length + 1 }, (_, index) => index);

  for (let i = 1; i <= from.length; i++) {
    const current = [i];

    for (let j = 1; j <= to.length; j++) {
      current[j] = Math.min(
        previous[j] + 1,
        current[j - 1] + 1,
        previous[j - 1] + (from[i - 1] === to[j - 1] ? 0 : 1)
      );
    }

    previous = current;
  }

  return previous[to.length];
};

export const similarGoogleFonts = (name: string) => {
  const wanted = squeezed(name);
  const named = `${words(name)} `;

  if (!wanted) {
    return [];
  }

  return [...familyBySqueezed]
    .map(([key, family]) => ({
      family,
      distance:
        named.startsWith(`${words(family)} `) ? MAX_DISTANCE : (
          distance(wanted, key.slice(0, wanted.length + MAX_DISTANCE))
        ),
      extra: Math.abs(key.length - wanted.length),
    }))
    .filter(({ distance }) => distance <= MAX_DISTANCE)
    .sort((a, b) => a.distance - b.distance || a.extra - b.extra)
    .slice(0, MAX_SIMILAR)
    .map(({ family }) => family);
};
