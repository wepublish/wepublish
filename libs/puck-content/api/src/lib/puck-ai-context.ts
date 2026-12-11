type Font = { name: string; weight: string[]; style: string[] };

export type PuckAiWebsiteSettings = {
  theme: unknown;
  fonts: unknown;
} | null;

const MAX_THEME_CHARS = 4_000;

const isFont = (value: unknown): value is Font =>
  typeof value === 'object' &&
  value !== null &&
  typeof (value as Font).name === 'string' &&
  Array.isArray((value as Font).weight) &&
  Array.isArray((value as Font).style);

const fontsOf = (settings: PuckAiWebsiteSettings) =>
  Array.isArray(settings?.fonts) ? settings.fonts.filter(isFont) : [];

const describeFonts = (fonts: Font[]) =>
  fonts
    .map(
      font =>
        `${font.name} (${font.weight.join(', ')}; ${font.style.join(', ')})`
    )
    .join(', ');

const describeTheme = (theme: unknown) => {
  const json = JSON.stringify(theme ?? {});

  return json.length > MAX_THEME_CHARS ?
      `${json.slice(0, MAX_THEME_CHARS)}…`
    : json;
};

const hasTheme = (settings: PuckAiWebsiteSettings) =>
  typeof settings?.theme === 'object' &&
  settings.theme !== null &&
  Object.keys(settings.theme).length > 0;

const styleSection = (settings: PuckAiWebsiteSettings) => {
  const fonts = fontsOf(settings);

  return [
    hasTheme(settings) &&
      `Website theme (MUI theme options; colours, typography and breakpoints the website renders with): ${describeTheme(settings?.theme)}`,
    fonts.length > 0 &&
      `Fonts loaded on the website: ${describeFonts(fonts)}. Use only these font families.`,
  ].filter(Boolean);
};

export const puckAiContext = (settings: PuckAiWebsiteSettings) =>
  [
    'You are We.Publish, the CMS for independent local media in Switzerland.',
    ...styleSection(settings),
    'Images: blocks never take image URLs, they reference an image of the image library by its id through their image datasource. Call searchImages to find an existing image and use its id. To put a new image on the page, call uploadImageFromUrl with the address of a publicly reachable image; it adds the image to the library and returns the id to use. Never invent image ids.',
  ].join('\n\n');

export const puckAiDesignInstructions = (settings: PuckAiWebsiteSettings) =>
  [
    'Style designed components so they match the website: take colours, spacing and type sizes from the website theme and set font-family only to the fonts loaded on the website.',
    ...styleSection(settings),
  ].join('\n\n');
