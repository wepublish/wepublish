import { createTheme } from '@mui/material/styles';
import { changeDesign, design } from './design';
import { fakeContext } from './testing';

const LOGO = 'clx4k2p1c0000qzrmn831i7r1';
const NEW_LOGO = 'clx4k2p1c0000qzrmn831i7r2';

const storedTheme = () => ({
  palette: {
    primary: {
      main: '#E91E63',
      light: '#ED4B82',
      dark: '#A31545',
      contrastText: '#FFFFFF',
    },
    secondary: { main: '#333333' },
    accent: {},
    info: {},
    success: {},
    warning: {},
    error: {},
    background: { default: '#FAFAFA', paper: null },
    text: { primary: '#111111' },
    divider: null,
  },
  typography: {
    allVariants: { fontFamily: '"Inter", Helvetica, Arial, sans-serif' },
    h1: {
      fontFamily: '"Lora", Helvetica, Arial, sans-serif',
      fontSize: '3rem',
      fontWeight: 600,
    },
    h2: { fontFamily: '"Lora", Helvetica, Arial, sans-serif' },
    h3: { fontFamily: '"Inter", Helvetica, Arial, sans-serif' },
    body1: { fontSize: '1rem' },
  },
});

const fonts = [
  { name: 'Inter', documentId: null, weight: [400, 700], style: ['normal'] },
  { name: 'Lora', documentId: 'doc-1', weight: [400], style: ['normal'] },
  { name: 'Lora', documentId: 'doc-2', weight: [700], style: ['normal'] },
];

const profile = {
  name: 'Stadtblatt',
  themeColor: '#E91E63',
  themeFontColor: '#FFFFFF',
  callToActionURL: 'https://example.ch/abo',
  callToActionImageURL: null,
  callToActionText: [{ type: 'paragraph', children: [{ text: 'Abo' }] }],
  logoID: LOGO,
  squareLogoId: 'square-1',
  callToActionImageID: 'cta-1',
};

const readContext = (theme: unknown = storedTheme()) =>
  fakeContext({
    DesignSettings: {
      websiteSettings: { theme, fonts },
      peerProfile: {
        logo: { id: LOGO, url: 'https://media.example.ch/logo.png' },
        squareLogo: null,
      },
    },
  });

const writeContext = ({
  theme = storedTheme() as unknown,
  peer = profile as Record<string, unknown>,
  permissions = [
    'CAN_UPDATE_WEBSITE_SETTINGS',
    'CAN_UPDATE_PEER_PROFILE',
    'CAN_GET_IMAGE',
  ],
  failLogo = false,
} = {}) =>
  fakeContext(
    {
      DesignForChange: { websiteSettings: { theme, fonts } },
      ChangeDesign: ({ theme }: Record<string, unknown>) => ({
        updateWebsiteSettings: { theme },
      }),
      ChangeDesignAndFonts: ({ theme }: Record<string, unknown>) => ({
        updateWebsiteSettings: { theme },
      }),
      PeerProfileForLogo: { peerProfile: peer },
      FindImage: ({ id }: Record<string, unknown>) => ({
        image: id === NEW_LOGO ? { id } : null,
      }),
      ChangeLogo: () => {
        if (failLogo) {
          throw new Error('The database is not reachable.');
        }

        return { updatePeerProfile: { logoID: NEW_LOGO } };
      },
    },
    { permissions, mayWrite: true }
  );

const sentTheme = (context: ReturnType<typeof writeContext>) =>
  context.asked.find(({ name }) => name.startsWith('ChangeDesign'))?.variables[
    'theme'
  ] as ReturnType<typeof storedTheme>;

const hexOf = (css: string) => {
  if (css === '#fff') {
    return '#FFFFFF';
  }

  if (css === 'rgba(0, 0, 0, 0.87)') {
    return '#000000DE';
  }

  return css.startsWith('#') ?
      css.toUpperCase()
    : `#${(css.match(/\d+/g) ?? [])
        .slice(0, 3)
        .map(value => Number(value).toString(16).padStart(2, '0'))
        .join('')
        .toUpperCase()}`;
};

describe('design', () => {
  it('shows the colors, fonts and logo with links to change them', async () => {
    const result = await design.run({}, readContext());

    expect(result).toEqual({
      colors: {
        primary: '#E91E63',
        secondary: '#333333',
        accent: 'default',
        info: 'default',
        success: 'default',
        warning: 'default',
        error: 'default',
        background: '#FAFAFA',
        paper: 'default',
        text: '#111111',
        divider: 'default',
      },
      fonts: {
        all: 'Inter',
        headings: 'mixed',
        text: 'default',
        teasers: 'default',
      },
      available_fonts: [
        { name: 'Inter', kind: 'Google' },
        { name: 'Lora', kind: 'uploaded' },
      ],
      logo: 'https://media.example.ch/logo.png',
      edit: {
        colors_and_sizes: 'https://editor.example.ch/settings/website/theme',
        fonts: 'https://editor.example.ch/settings/website/fonts',
        logo: 'https://editor.example.ch/peering/profile/edit',
      },
      note: expect.stringContaining('https://example.ch'),
    });
  });

  it('shows a website without any design settings', async () => {
    const context = fakeContext({
      DesignSettings: {
        websiteSettings: { theme: {}, fonts: [] },
        peerProfile: { logo: null, squareLogo: null },
      },
    });

    const result = await design.run({}, context);

    expect(result.colors.primary).toBe('default');
    expect(result.fonts).toEqual({
      all: 'default',
      headings: 'default',
      text: 'default',
      teasers: 'default',
    });
    expect(result.available_fonts).toEqual([]);
    expect(result.logo).toBe('not set');
  });

  it('names one font for a group that uses it everywhere', async () => {
    const theme = storedTheme();
    theme.typography.h3.fontFamily = '"Lora", Helvetica, Arial, sans-serif';
    Object.assign(theme.typography, {
      h4: { fontFamily: "'Lora', serif" },
      h5: { fontFamily: 'Lora' },
      h6: { fontFamily: '"Lora", Helvetica, Arial, sans-serif' },
    });

    const result = await design.run({}, readContext(theme));

    expect(result.fonts.headings).toBe('Lora');
  });
});

describe('change_design', () => {
  it.each([
    '#006400',
    '#E91E63',
    '#f5ff64',
    '#123',
    '#808080',
    '#7f7f7f',
    '#959595',
    '#1976d2',
    '#ff9800',
    '#FFFFFF',
    '#000000',
  ])('works out the shades of %s exactly as the website does', async main => {
    const context = writeContext();

    await changeDesign.run({ colors: { accent: main } }, context);

    const mui = createTheme({ palette: { primary: { main } } }).palette.primary;

    expect(sentTheme(context).palette.accent).toEqual({
      main: hexOf(
        main.length === 4 ?
          `#${[...main.slice(1)].map(digit => digit + digit).join('')}`
        : main
      ),
      light: hexOf(mui.light),
      dark: hexOf(mui.dark),
      contrastText: hexOf(mui.contrastText),
    });
  });

  it('changes only the colors it is sent and keeps everything else', async () => {
    const context = writeContext();

    const result = await changeDesign.run(
      { colors: { primary: '#006400', background: '#fff' } },
      context
    );
    const stored = storedTheme();

    expect(context.asked.map(({ name }) => name)).toEqual([
      'DesignForChange',
      'ChangeDesign',
    ]);
    expect(Object.keys(context.asked[1].variables)).toEqual(['theme']);
    expect(sentTheme(context)).toEqual({
      ...stored,
      palette: {
        ...stored.palette,
        primary: {
          main: '#006400',
          light: '#338333',
          dark: '#004600',
          contrastText: '#FFFFFF',
        },
        background: { default: '#FFFFFF', paper: null },
      },
    });
    expect(result.changed).toEqual([
      { what: 'primary color', before: '#E91E63', after: '#006400' },
      { what: 'background color', before: '#FAFAFA', after: '#FFFFFF' },
    ]);
    expect(result.note).toContain('https://example.ch');
    expect(result.note).toContain(
      'Saved. Pages may be cached, so it can take a few minutes to show; a reader with the site open sees it after reloading.'
    );
  });

  it('builds the whole theme where the website has none yet', async () => {
    const context = writeContext({ theme: {} });

    const result = await changeDesign.run(
      { colors: { divider: '#DDDDDD' } },
      context
    );

    expect(sentTheme(context)).toEqual({
      palette: {
        primary: {},
        secondary: {},
        accent: {},
        info: {},
        success: {},
        warning: {},
        error: {},
        background: {},
        text: {},
        divider: '#DDDDDD',
      },
      typography: {},
    });
    expect(result.changed).toEqual([
      { what: 'divider color', before: 'default', after: '#DDDDDD' },
    ]);
  });

  it('goes back to the default colors of the website', async () => {
    const context = writeContext();

    const result = await changeDesign.run(
      {
        colors: { primary: 'Default', background: 'default', info: 'default' },
      },
      context
    );
    const { palette } = sentTheme(context);

    expect(palette.primary).toEqual({});
    expect(palette.background).toEqual({ paper: null });
    expect(result.changed).toEqual([
      { what: 'primary color', before: '#E91E63', after: 'default' },
      { what: 'background color', before: '#FAFAFA', after: 'default' },
      { what: 'info color', before: 'default', after: 'default' },
    ]);
  });

  it('sends only palette and typography, without what the website cannot read', async () => {
    const theme = {
      ...storedTheme(),
      components: { MuiButton: {} },
    } as Record<string, any>;
    theme['palette'].info = { main: 'rgb(2, 136, 209)', light: '#03A9F4' };
    theme['palette'].warning = 'orange';
    theme['palette'].grey = { 500: '#9E9E9E' };
    theme['palette'].divider = 'hsl(0, 0%, 80%)';
    theme['typography'].h2 = {
      fontFamily: '"Lora"; } body { display: none',
      fontSize: '2rem',
    };
    theme['typography'].h4 = '"Lora"';
    const context = writeContext({ theme });

    const result = await changeDesign.run(
      { colors: { primary: '#006400' } },
      context
    );
    const sent = sentTheme(context) as Record<string, any>;

    expect(Object.keys(sent).sort()).toEqual(['palette', 'typography']);
    expect(sent['palette'].info).toEqual({ light: '#03A9F4' });
    expect(sent['palette'].warning).toEqual({});
    expect(sent['palette']).not.toHaveProperty('grey');
    expect(sent['palette']).not.toHaveProperty('divider');
    expect(sent['typography'].h2).toEqual({ fontSize: '2rem' });
    expect(sent['typography']).not.toHaveProperty('h4');
    expect(result.note).toContain(
      'Removed because the website cannot read it: theme.palette.info.main, theme.palette.warning, theme.palette.divider, theme.palette.grey, theme.typography.h2.fontFamily, theme.typography.h4.'
    );
  });

  it('says what was saved when the logo then fails', async () => {
    const context = writeContext({ failLogo: true });

    await expect(
      changeDesign.run(
        { colors: { primary: '#006400' }, logo: `image:${NEW_LOGO}` },
        context
      )
    ).rejects.toThrow(
      'Saved: primary color #006400. The logo was not changed: The database is not reachable.'
    );
  });

  it('sets a font of the website the way the editor does, whatever its capitals', async () => {
    const context = writeContext();

    const result = await changeDesign.run(
      { fonts: { headings: 'lora', all: 'default' } },
      context
    );
    const { typography } = sentTheme(context);
    const lora = '"Lora", Helvetica, Arial, sans-serif';

    expect(typography).toEqual({
      allVariants: {},
      h1: { fontFamily: lora, fontSize: '3rem', fontWeight: 600 },
      h2: { fontFamily: lora },
      h3: { fontFamily: lora },
      h4: { fontFamily: lora },
      h5: { fontFamily: lora },
      h6: { fontFamily: lora },
      body1: { fontSize: '1rem' },
    });
    expect(sentTheme(context).palette).toEqual(storedTheme().palette);
    expect(result.changed).toEqual([
      { what: 'headings font', before: 'mixed', after: 'Lora' },
      { what: 'all font', before: 'Inter', after: 'default' },
    ]);
  });

  it('adds a Google font the website does not have yet, with the weights its titles use', async () => {
    const context = writeContext();

    const result = await changeDesign.run(
      { fonts: { headings: 'Playfair Display', teasers: 'Playfair Display' } },
      context
    );
    const playfair = '"Playfair Display", Helvetica, Arial, sans-serif';

    expect(context.asked.map(({ name }) => name)).toEqual([
      'DesignForChange',
      'ChangeDesignAndFonts',
    ]);
    expect(context.asked[1].variables['fonts']).toEqual([
      ...fonts,
      {
        name: 'Playfair Display',
        weight: ['Regular', 'SemiBold', 'Bold'],
        style: ['normal', 'italic'],
        documentId: null,
      },
    ]);
    expect(sentTheme(context).typography.h1).toEqual({
      fontFamily: playfair,
      fontSize: '3rem',
      fontWeight: 600,
    });
    expect(result.changed).toEqual([
      {
        what: 'fonts of the website',
        before: 'Inter and Lora',
        after: 'Inter, Lora and Playfair Display',
      },
      { what: 'headings font', before: 'mixed', after: 'Playfair Display' },
      { what: 'teasers font', before: 'default', after: 'Playfair Display' },
    ]);
    expect(result.note).toContain(
      'Added as Google font: Playfair Display. To remove it from the fonts: https://editor.example.ch/settings/website/fonts.'
    );
    expect(result.note).not.toContain('does not load');
  });

  it('writes a Google font as Google does, with only the weights and styles it has', async () => {
    const context = writeContext();

    await changeDesign.run(
      { fonts: { headings: 'lobster', text: 'open-sans' } },
      context
    );

    expect(context.asked[1].variables['fonts']).toEqual([
      ...fonts,
      {
        name: 'Lobster',
        weight: ['Regular'],
        style: ['normal'],
        documentId: null,
      },
      {
        name: 'Open Sans',
        weight: ['Regular', 'Bold'],
        style: ['normal', 'italic'],
        documentId: null,
      },
    ]);
    expect(sentTheme(context).typography.body1.fontFamily).toBe(
      '"Open Sans", Helvetica, Arial, sans-serif'
    );
  });

  it('sends the fonts only when it adds one', async () => {
    const context = writeContext();

    await changeDesign.run({ fonts: { headings: 'inter' } }, context);

    expect(context.asked.map(({ name }) => name)).toEqual([
      'DesignForChange',
      'ChangeDesign',
    ]);
    expect(Object.keys(context.asked[1].variables)).toEqual(['theme']);
  });

  it.each([
    [{ colors: { primary: 'darkgreen' } }, '"darkgreen" is not a hex color'],
    [{ colors: { primary: '#0064' } }, '"#0064" is not a hex color'],
    [
      { colors: { primary: '#006400' }, fonts: { headings: 'Robotoo' } },
      'The website has no font "Robotoo"; it has Inter and Lora. Google has none of that name either; similar: "Roboto", "Roboto Mono", "Roboto Condensed". Send a Google font by its exact name as on fonts.google.com, e.g. "Playfair Display"; any other font the person adds in the editor (https://editor.example.ch/settings/website/fonts), then try again.',
    ],
    [
      { fonts: { headings: 'Helvetica' } },
      'The website has no font "Helvetica"; it has Inter and Lora. Google has none of that name either. Send a Google font',
    ],
    [
      { fonts: { headings: 'Lora; color: red' } },
      'The website has no font "Lora; color: red"',
    ],
    [{ colors: { brand: '#006400' } }, 'brand'],
    [{ fonts: { titles: 'Inter' } }, 'titles'],
    [{}, 'Send colors, fonts or logo.'],
    [{ colors: {}, fonts: {} }, 'Send colors, fonts or logo.'],
  ])('changes nothing for %j', async (input, message) => {
    const context = writeContext();

    await expect(changeDesign.run(input, context)).rejects.toThrow(message);
    await expect(changeDesign.run(input, context)).rejects.toThrow(
      'Nothing was changed.'
    );
    expect(
      context.asked.filter(({ name }) => name.startsWith('Change'))
    ).toEqual([]);
  });

  it('changes nothing for someone who may not change the website settings', async () => {
    const context = writeContext({ permissions: [] });

    await expect(
      changeDesign.run({ colors: { primary: '#006400' } }, context)
    ).rejects.toThrow('may not change the website settings');
    expect(context.asked).toEqual([]);
  });

  it('changes the logo and sends the rest of the media profile as it is', async () => {
    const context = writeContext();

    const result = await changeDesign.run(
      { logo: `image:${NEW_LOGO}` },
      context
    );

    expect(context.asked.at(-1)).toEqual({
      name: 'ChangeLogo',
      variables: { ...profile, logoID: NEW_LOGO },
    });
    expect(context.asked.map(({ name }) => name)).not.toContain('ChangeDesign');
    expect(result.changed).toEqual([
      { what: 'logo', before: `image:${LOGO}`, after: `image:${NEW_LOGO}` },
    ]);
  });

  it.each([
    [{ ...profile, squareLogoId: null }],
    [{ ...profile, callToActionImageID: null }],
  ])(
    'leaves the logo to the editor while the media profile misses an image',
    async peer => {
      const context = writeContext({ peer });

      await expect(
        changeDesign.run(
          { colors: { primary: '#006400' }, logo: NEW_LOGO },
          context
        )
      ).rejects.toThrow(
        'The media profile has no square logo or call-to-action image yet, so the logo cannot be changed here. Set it in the editor: https://editor.example.ch/peering/profile/edit. Nothing was changed.'
      );
      expect(
        context.asked.filter(({ name }) => name.startsWith('Change'))
      ).toEqual([]);
    }
  );

  it('changes no logo to an image that is not in the library', async () => {
    const context = writeContext();

    await expect(
      changeDesign.run({ logo: 'image:clx4k2p1c0000qzrmn831i7r9' }, context)
    ).rejects.toThrow('There is no image');
    expect(context.asked.map(({ name }) => name)).not.toContain('ChangeLogo');
  });

  it('changes no logo for someone who may not change the media profile', async () => {
    const context = writeContext({
      permissions: ['CAN_UPDATE_WEBSITE_SETTINGS', 'CAN_GET_IMAGE'],
    });

    await expect(
      changeDesign.run(
        { colors: { primary: '#006400' }, logo: NEW_LOGO },
        context
      )
    ).rejects.toThrow('may not change the media profile');
    expect(context.asked).toEqual([]);
  });
});
