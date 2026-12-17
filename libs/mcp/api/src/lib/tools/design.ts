import {
  CanUpdatePeerProfile,
  CanUpdateWebsiteSettings,
} from '@wepublish/permissions';
import {
  googleFontFaces,
  googleFontFamily,
  similarGoogleFonts,
} from '@wepublish/utils/google-fonts';
import { OperationRefused } from '../graphql/operation-guard';
import { ContentTool, ToolContext } from './content-tool';
import { assertImages } from './images';
import { referenceOf } from './links';

const FAMILIES = [
  'primary',
  'secondary',
  'accent',
  'info',
  'success',
  'warning',
  'error',
] as const;

const SINGLES = {
  background: ['background', 'default'],
  paper: ['background', 'paper'],
  text: ['text', 'primary'],
  divider: ['divider'],
} as const;

const GROUPS = {
  all: ['allVariants'],
  headings: ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'],
  text: ['body1', 'body2', 'caption'],
  teasers: ['teaserPretitle', 'teaserTitle', 'teaserLead', 'teaserMeta'],
} as const;

type Family = (typeof FAMILIES)[number];
type ColorKey = Family | keyof typeof SINGLES;
type Group = keyof typeof GROUPS;

const COLORS = [...FAMILIES, ...Object.keys(SINGLES)] as ColorKey[];
const FONT_GROUPS = Object.keys(GROUPS) as Group[];

const HEX = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;
const STORED_HEX = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;
const OUTSIDE_STYLE = /[<{};]/;
const PALETTE_KEYS: string[] = [...FAMILIES, 'background', 'text', 'divider'];
const SHADES = ['main', 'light', 'dark', 'contrastText'];
const DEFAULT = 'default';
const WEIGHTS = [
  'Thin',
  'ExtraLight',
  'Light',
  'Regular',
  'Medium',
  'SemiBold',
  'Bold',
  'ExtraBold',
  'Black',
];
const WEIGHT_OF: Record<string, string> = {
  ...Object.fromEntries(
    WEIGHTS.map((weight, index) => [String((index + 1) * 100), weight])
  ),
  normal: 'Regular',
  bold: 'Bold',
};

type Json = Record<string, unknown>;
type Font = {
  name: string;
  documentId?: string | null;
  weight?: string[];
  style?: string[];
};

const isObject = (value: unknown): value is Json =>
  !!value && typeof value === 'object' && !Array.isArray(value);

const objectIn = (parent: Json, key: string): Json => {
  const found = parent[key];

  if (isObject(found)) {
    return found;
  }

  const created: Json = {};
  parent[key] = created;

  return created;
};

const fullHex = (hex: string) => {
  const digits = hex.slice(1);

  return `#${(digits.length === 3 ?
    [...digits].map(digit => digit + digit).join('')
  : digits
  ).toUpperCase()}`;
};

const channelsOf = (hex: string) =>
  [1, 3, 5].map(at => parseInt(fullHex(hex).slice(at, at + 2), 16));

const hexOf = (channels: number[]) =>
  `#${channels
    .map(channel => Math.trunc(channel).toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase()}`;

const luminanceOf = (channels: number[]) => {
  const [red, green, blue] = channels.map(channel => {
    const value = channel / 255;

    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });

  return Number((0.2126 * red + 0.7152 * green + 0.0722 * blue).toFixed(3));
};

const TONAL_OFFSET = 0.2;

export const shadesOf = (main: string) => {
  const channels = channelsOf(main);

  return {
    main: fullHex(main),
    light: hexOf(
      channels.map(channel => channel + (255 - channel) * TONAL_OFFSET)
    ),
    dark: hexOf(channels.map(channel => channel * (1 - TONAL_OFFSET * 1.5))),
    contrastText:
      1.05 / (luminanceOf(channels) + 0.05) >= 3 ? '#FFFFFF' : '#000000DE',
  };
};

const fontNameOf = (fontFamily: unknown) =>
  typeof fontFamily === 'string' ?
    fontFamily
      .split(',')[0]
      .trim()
      .replace(/^(['"])(.*)\1$/, '$2')
  : '';

const fontOf = (typography: Json, group: Group) => {
  const names = GROUPS[group].map(variant => {
    const style = typography[variant];

    return (isObject(style) && fontNameOf(style['fontFamily'])) || 'default';
  });

  return new Set(names).size === 1 ? names[0] : 'mixed';
};

const colorAt = (palette: Json, key: ColorKey): unknown => {
  if ((FAMILIES as readonly string[]).includes(key)) {
    const family = palette[key];

    return isObject(family) ? family['main'] : undefined;
  }

  const [section, name] = SINGLES[key as keyof typeof SINGLES];
  const value = palette[section];

  return (
    name ?
      isObject(value) ? value[name]
      : undefined
    : value
  );
};

const shownColor = (value: unknown) =>
  typeof value === 'string' && value.trim() ? value : undefined;

const fontNames = (fonts: Font[]) => [
  ...new Set(fonts.map(({ name }) => name)),
];

const listed = (names: string[]) =>
  names.length > 1 ?
    `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`
  : (names[0] ?? 'none yet');

const themeOf = (value: unknown): Json =>
  isObject(value) ? structuredClone(value) : {};

const isColor = (value: unknown) =>
  value === null || (typeof value === 'string' && STORED_HEX.test(value));

const cleanStyle = (
  style: Json,
  path: string,
  depth: number,
  removed: string[]
): Json =>
  Object.fromEntries(
    Object.entries(style).flatMap(([key, value]) => {
      const at = `${path}.${key}`;

      if (
        OUTSIDE_STYLE.test(key) ||
        (typeof value === 'string' && OUTSIDE_STYLE.test(value)) ||
        Array.isArray(value) ||
        (isObject(value) && depth >= 2)
      ) {
        removed.push(at);

        return [];
      }

      return [
        [
          key,
          isObject(value) ? cleanStyle(value, at, depth + 1, removed) : value,
        ],
      ];
    })
  );

const readableTheme = (stored: unknown) => {
  const removed: string[] = [];
  const source = isObject(stored) ? stored : {};
  const palette: Json = {};
  const typography: Json = {};

  for (const [key, value] of Object.entries(
    isObject(source['palette']) ? source['palette'] : {}
  )) {
    const path = `theme.palette.${key}`;

    if (
      !PALETTE_KEYS.includes(key) ||
      (key === 'divider' ? !isColor(value) : !isObject(value))
    ) {
      removed.push(path);
      continue;
    }

    palette[key] =
      isObject(value) ?
        Object.fromEntries(
          Object.entries(value).filter(
            ([name, color]) =>
              (isColor(color) && !OUTSIDE_STYLE.test(name)) ||
              !removed.push(`${path}.${name}`)
          )
        )
      : value;
  }

  for (const [key, value] of Object.entries(
    isObject(source['typography']) ? source['typography'] : {}
  )) {
    const path = `theme.typography.${key}`;

    if (OUTSIDE_STYLE.test(key) || !isObject(value)) {
      removed.push(path);
      continue;
    }

    typography[key] = cleanStyle(value, path, 1, removed);
  }

  return { theme: { palette, typography }, removed };
};

const siteOf = ({ websiteURL }: ToolContext) => websiteURL ?? 'the website';

const editLinks = ({ editorURL }: ToolContext) => ({
  colors_and_sizes: `${editorURL}/settings/website/theme`,
  fonts: `${editorURL}/settings/website/fonts`,
  logo: `${editorURL}/peering/profile/edit`,
});

const DESIGN = /* GraphQL */ `
  query DesignSettings {
    websiteSettings {
      theme
      fonts {
        name
        documentId
      }
    }
    peerProfile {
      logo {
        id
        url
      }
    }
  }
`;

type DesignOutput = {
  colors: Record<ColorKey, string>;
  fonts: Record<Group, string>;
  available_fonts: { name: string; kind: 'Google' | 'uploaded' }[];
  logo: string;
  edit: ReturnType<typeof editLinks>;
  note: string;
};

export const design: ContentTool<Record<string, never>, DesignOutput> = {
  name: 'design',
  title: 'Colors, fonts and logo of the website',
  description:
    'Shows the colors, fonts and logo set for the website, with links to change them in the editor. Some websites have their design in code and use only part of these settings.',
  inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  outputSchema: {
    type: 'object',
    properties: {
      colors: {
        type: 'object',
        description:
          'Hex colors; "default" is the website\'s own. primary is the main brand color; paper the background of cards and boxes.',
      },
      fonts: {
        type: 'object',
        description:
          'For all text, headings, body text and teasers: a font name, "default" for the website\'s built-in font, or "mixed".',
      },
      available_fonts: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            name: { type: 'string' },
            kind: { type: 'string', enum: ['Google', 'uploaded'] },
          },
          required: ['name', 'kind'],
        },
      },
      logo: { type: 'string' },
      edit: { type: 'object' },
      note: { type: 'string' },
    },
    required: ['colors', 'fonts', 'available_fonts', 'logo', 'edit', 'note'],
  },
  documents: [DESIGN],
  run: async (_, context) => {
    const { data } = await context.ask<{
      websiteSettings?: { theme?: unknown; fonts?: Font[] | null } | null;
      peerProfile?: { logo?: { url?: string | null } | null } | null;
    }>(DESIGN);
    const theme = themeOf(data.websiteSettings?.theme);
    const palette = isObject(theme['palette']) ? theme['palette'] : {};
    const typography = isObject(theme['typography']) ? theme['typography'] : {};
    const fonts = data.websiteSettings?.fonts ?? [];

    return {
      colors: Object.fromEntries(
        COLORS.map(key => [key, shownColor(colorAt(palette, key)) ?? DEFAULT])
      ) as Record<ColorKey, string>,
      fonts: Object.fromEntries(
        FONT_GROUPS.map(group => [group, fontOf(typography, group)])
      ) as Record<Group, string>,
      available_fonts: fontNames(fonts).map(name => ({
        name,
        kind:
          fonts.some(font => font.name === name && font.documentId) ? 'uploaded'
          : 'Google',
      })),
      logo: data.peerProfile?.logo?.url ?? 'not set',
      edit: editLinks(context),
      note: `A website with its design in code may use only part of these settings: check ${siteOf(context)}. To change them use change_design if you have it; otherwise the person changes them in the editor, with the links under edit.`,
    };
  },
};

const DESIGN_FOR_CHANGE = /* GraphQL */ `
  query DesignForChange {
    websiteSettings {
      theme
      fonts {
        name
        weight
        style
        documentId
      }
    }
  }
`;

const CHANGE = /* GraphQL */ `
  mutation ChangeDesign($theme: JSONObject!) {
    updateWebsiteSettings(theme: $theme) {
      theme
    }
  }
`;

const CHANGE_WITH_FONTS = /* GraphQL */ `
  mutation ChangeDesignAndFonts(
    $theme: JSONObject!
    $fonts: [WebsiteRemoteFontInput!]!
  ) {
    updateWebsiteSettings(theme: $theme, fonts: $fonts) {
      theme
    }
  }
`;

const PEER_PROFILE = /* GraphQL */ `
  query PeerProfileForLogo {
    peerProfile {
      name
      themeColor
      themeFontColor
      callToActionURL
      callToActionImageURL
      callToActionText
      logoID
      squareLogoId
      callToActionImageID
    }
  }
`;

const CHANGE_LOGO = /* GraphQL */ `
  mutation ChangeLogo(
    $name: String!
    $themeColor: Color!
    $themeFontColor: Color!
    $callToActionURL: String!
    $callToActionImageURL: String
    $callToActionText: RichText
    $logoID: String!
    $squareLogoId: String!
    $callToActionImageID: String!
  ) {
    updatePeerProfile(
      name: $name
      themeColor: $themeColor
      themeFontColor: $themeFontColor
      callToActionURL: $callToActionURL
      callToActionImageURL: $callToActionImageURL
      callToActionText: $callToActionText
      logoID: $logoID
      squareLogoId: $squareLogoId
      callToActionImageID: $callToActionImageID
    ) {
      logoID
    }
  }
`;

type PeerProfile = {
  name: string;
  themeColor: string;
  themeFontColor: string;
  callToActionURL: string;
  callToActionImageURL?: string | null;
  callToActionText?: unknown;
  logoID?: string | null;
  squareLogoId?: string | null;
  callToActionImageID?: string | null;
};

export type ChangeDesignInput = {
  colors?: Record<string, unknown> | null;
  fonts?: Record<string, unknown> | null;
  logo?: string | null;
};

type Change = { what: string; before: string; after: string };

type ChangeDesignOutput = { changed: Change[]; note: string };

const refuse = (message: string): never => {
  throw new OperationRefused(`${message} Nothing was changed.`);
};

const colorsOf = (colors: ChangeDesignInput['colors']) =>
  Object.entries(colors ?? {}).map(([key, value]) => {
    if (!(COLORS as string[]).includes(key)) {
      refuse(`There is no color "${key}". Colors: ${COLORS.join(', ')}.`);
    }

    const color = String(value ?? '').trim();

    if (color.toLowerCase() === DEFAULT) {
      return [key as ColorKey, DEFAULT] as const;
    }

    if (!HEX.test(color)) {
      refuse(
        `"${color}" is not a hex color. Send colors as hex, e.g. "#006400" for dark green.`
      );
    }

    return [key as ColorKey, color] as const;
  });

const fontsOf = (fonts: ChangeDesignInput['fonts']) =>
  Object.entries(fonts ?? {}).map(([group, value]) => {
    if (!(FONT_GROUPS as string[]).includes(group)) {
      refuse(
        `There is no font group "${group}". Groups: ${FONT_GROUPS.join(', ')}.`
      );
    }

    return [group as Group, String(value ?? '').trim()] as const;
  });

const logoOf = (logo: string, context: ToolContext) => {
  const { type, id } = referenceOf(logo, context) ?? {};

  if (!id || (type && type !== 'image')) {
    refuse(
      'Send as logo the id of an image in the library, like image:…: find it with search and type: image, or add it with upload_image.'
    );
  }

  return id as string;
};

const changeColor = (palette: Json, key: ColorKey, color: string): Change => {
  const before = shownColor(colorAt(palette, key)) ?? DEFAULT;
  const after = color === DEFAULT ? DEFAULT : fullHex(color);

  if ((FAMILIES as readonly string[]).includes(key)) {
    const family = objectIn(palette, key);

    if (after === DEFAULT) {
      SHADES.forEach(shade => delete family[shade]);
    } else {
      Object.assign(family, shadesOf(color));
    }
  } else {
    const [section, name] = SINGLES[key as keyof typeof SINGLES];
    const holder = name ? objectIn(palette, section) : palette;
    const field = name ?? section;

    if (after === DEFAULT) {
      delete holder[field];
    } else {
      holder[field] = after;
    }
  }

  return { what: `${key} color`, before, after };
};

const changeFont = (
  typography: Json,
  group: Group,
  font: Font | undefined
): Change => {
  const before = fontOf(typography, group);

  for (const variant of GROUPS[group]) {
    const style = objectIn(typography, variant);

    if (font) {
      style['fontFamily'] = `"${font.name}", Helvetica, Arial, sans-serif`;
    } else {
      delete style['fontFamily'];
    }
  }

  return { what: `${group} font`, before, after: font?.name ?? DEFAULT };
};

const weightsFor = (typography: Json, groups: Group[]) => {
  const used = groups.flatMap(group =>
    GROUPS[group].map(variant => {
      const style = typography[variant];

      return isObject(style) ?
          WEIGHT_OF[String(style['fontWeight']).toLowerCase()]
        : undefined;
    })
  );

  return WEIGHTS.filter(
    weight => weight === 'Regular' || weight === 'Bold' || used.includes(weight)
  );
};

const changedTheme = async (
  colors: (readonly [ColorKey, string])[],
  fonts: (readonly [Group, string])[],
  context: ToolContext
) => {
  const { data } = await context.ask<{
    websiteSettings?: { theme?: unknown; fonts?: Font[] | null } | null;
  }>(DESIGN_FOR_CHANGE);
  const available = data.websiteSettings?.fonts ?? [];
  const added: Font[] = [];
  const chosen = fonts.map(([group, name]) => {
    if (name.toLowerCase() === DEFAULT) {
      return [group, undefined] as const;
    }

    const known = (wanted: string) =>
      [...available, ...added].find(
        found => found.name.toLowerCase() === wanted.toLowerCase()
      );
    const font = known(name);

    if (font) {
      return [group, font] as const;
    }

    const family = googleFontFamily(name);

    if (!family) {
      const similar = similarGoogleFonts(name).map(found => `"${found}"`);

      refuse(
        `The website has no font "${name}"; it has ${listed(fontNames(available))}. Google has none of that name either${similar.length ? `; similar: ${similar.join(', ')}` : ''}. Send a Google font by its exact name as on fonts.google.com, e.g. "Playfair Display"; any other font the person adds in the editor (${context.editorURL}/settings/website/fonts), then try again.`
      );
    }

    const same = known(family as string);

    if (same) {
      return [group, same] as const;
    }

    const faces = googleFontFaces(family as string);
    const google: Font = {
      name: family as string,
      weight: [],
      style: [
        ...(faces?.normal ? ['normal'] : []),
        ...(faces?.italic ? ['italic'] : []),
      ],
      documentId: null,
    };
    added.push(google);

    return [group, google] as const;
  });
  const { theme, removed } = readableTheme(data.websiteSettings?.theme);
  const palette = theme.palette;

  for (const family of FAMILIES) {
    objectIn(palette, family);
  }

  objectIn(palette, 'background');
  objectIn(palette, 'text');

  const typography = theme.typography;

  for (const font of added) {
    const offered = (googleFontFaces(font.name)?.weights ?? []).map(
      weight => WEIGHT_OF[String(weight)]
    );
    const used = weightsFor(
      typography,
      chosen.filter(([, used]) => used === font).map(([group]) => group)
    ).filter(weight => offered.includes(weight));

    font.weight = used.length ? used : offered.slice(0, 1);
  }

  const changed = [
    ...(added.length ?
      [
        {
          what: 'fonts of the website',
          before: listed(fontNames(available)),
          after: listed(fontNames([...available, ...added])),
        },
      ]
    : []),
    ...colors.map(([key, color]) => changeColor(palette, key, color)),
    ...chosen.map(([group, font]) => changeFont(typography, group, font)),
  ];

  return {
    theme,
    changed,
    removed,
    added: added.map(({ name }) => name),
    fonts: added.length ? [...available, ...added] : undefined,
  };
};

const profileForLogo = async (id: string, context: ToolContext) => {
  await assertImages([id], context);

  const { data } = await context.ask<{ peerProfile?: PeerProfile | null }>(
    PEER_PROFILE
  );
  const profile = data.peerProfile;

  if (!profile?.squareLogoId || !profile.callToActionImageID) {
    refuse(
      `The media profile has no square logo or call-to-action image yet, so the logo cannot be changed here. Set it in the editor: ${context.editorURL}/peering/profile/edit.`
    );
  }

  return profile as PeerProfile;
};

const NAMED_COLORS = COLORS.map(key => `"${key}"`).join(', ');

export const changeDesign: ContentTool<ChangeDesignInput, ChangeDesignOutput> =
  {
    name: 'change_design',
    title: 'Change colors, fonts or logo of the website',
    description:
      'Changes colors, fonts or the logo of the live website at once. Changes only what you send; everything else stays. Colors as hex, e.g. "#006400"; fonts by a name design lists, or a Google font by its exact name, which is then added to the website. Tell the person exactly what will change and wait for their yes.',
    inputSchema: {
      type: 'object',
      properties: {
        colors: {
          type: 'object',
          description: `Hex colors, e.g. {"primary": "#006400"}, or "default" for the website's own. primary: main brand color (buttons, links); secondary, accent: further brand colors; info, success, warning, error: messages; background: the page; paper: cards and boxes; text; divider: lines. The lighter and darker shades and the text color on it are worked out. Keys: ${NAMED_COLORS}.`,
        },
        fonts: {
          type: 'object',
          description:
            'A font name from design, or the exact name of a Google font as on fonts.google.com, e.g. "Playfair Display", which is then added to the fonts of the website; "default" for the website\'s built-in font. Keys: "all" for all text, "headings" for titles h1–h6, "text" for body text, "teasers" for teasers.',
        },
        logo: {
          type: 'string',
          maxLength: 200,
          description:
            'The new logo: an image id like image:… from search or upload_image.',
        },
      },
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: {
        changed: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              what: { type: 'string' },
              before: { type: 'string' },
              after: { type: 'string' },
            },
            required: ['what', 'before', 'after'],
          },
        },
        note: { type: 'string' },
      },
      required: ['changed', 'note'],
    },
    documents: [
      DESIGN_FOR_CHANGE,
      CHANGE,
      CHANGE_WITH_FONTS,
      PEER_PROFILE,
      CHANGE_LOGO,
    ],
    run: async (input, context) => {
      const colors = colorsOf(input.colors);
      const fonts = fontsOf(input.fonts);
      const logo = input.logo?.trim();

      if (!colors.length && !fonts.length && !logo) {
        refuse('Send colors, fonts or logo.');
      }

      if (
        (colors.length || fonts.length) &&
        !context.can(CanUpdateWebsiteSettings)
      ) {
        refuse(
          'The signed-in person may not change the website settings. Tell them.'
        );
      }

      if (logo && !context.can(CanUpdatePeerProfile)) {
        refuse(
          'The signed-in person may not change the media profile, where the logo is. Tell them.'
        );
      }

      const logoId = logo ? logoOf(logo, context) : undefined;
      const theme =
        colors.length || fonts.length ?
          await changedTheme(colors, fonts, context)
        : undefined;
      const profile =
        logoId ? await profileForLogo(logoId, context) : undefined;
      const changed = [...(theme?.changed ?? [])];

      if (theme?.fonts) {
        await context.change(CHANGE_WITH_FONTS, {
          theme: theme.theme,
          fonts: theme.fonts,
        });
      } else if (theme) {
        await context.change(CHANGE, { theme: theme.theme });
      }

      if (logoId && profile) {
        try {
          await context.change(CHANGE_LOGO, { ...profile, logoID: logoId });
        } catch (error) {
          if (!changed.length) {
            throw error;
          }

          throw new OperationRefused(
            `Saved: ${changed.map(({ what, after }) => `${what} ${after}`).join(', ')}. The logo was not changed: ${error instanceof Error ? error.message : String(error)}`
          );
        }

        changed.push({
          what: 'logo',
          before: profile.logoID ? `image:${profile.logoID}` : 'not set',
          after: `image:${logoId}`,
        });
      }

      const removed = theme?.removed ?? [];
      const added = theme?.added ?? [];

      return {
        changed,
        note: `Saved. Pages may be cached, so it can take a few minutes to show; a reader with the site open sees it after reloading. A website with its design in code may use only part of these settings: check ${siteOf(context)}. To undo, call change_design with the values under before; the lighter and darker shades are worked out again. Sizes and weights: ${context.editorURL}/settings/website/theme.${added.length ? ` Added as Google font: ${listed(added)}. To remove it from the fonts: ${context.editorURL}/settings/website/fonts.` : ''}${removed.length ? ` Removed because the website cannot read it: ${removed.join(', ')}.` : ''}`,
      };
    },
  };
