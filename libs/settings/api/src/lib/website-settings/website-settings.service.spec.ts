import type { Mock } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Test } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import { NamespacedCacheTestingModule } from '@wepublish/kv-ttl-cache/api/testing';
import { WebsiteSettingsService } from './website-settings.service';
import { FontStyle, FontWeight } from './website-settings.model';

describe('WebsiteSettingsService', () => {
  let service: WebsiteSettingsService;
  let prisma: {
    websiteSettings: {
      findFirst: Mock;
      findFirstOrThrow: Mock;
      update: Mock;
    };
  };

  beforeEach(async () => {
    const settings = { id: 'settings-1', analyticsGAEnabled: false };
    prisma = {
      websiteSettings: {
        findFirst: vi.fn().mockResolvedValue(settings),
        findFirstOrThrow: vi.fn().mockResolvedValue(settings),
        update: vi.fn().mockResolvedValue(settings),
      },
    };

    const module = await Test.createTestingModule({
      imports: [NamespacedCacheTestingModule.forRoot()],
      providers: [
        WebsiteSettingsService,
        { provide: PrismaClient, useValue: prisma },
      ],
    }).compile();

    service = module.get(WebsiteSettingsService);
  });

  it('serves the website settings from the cache', async () => {
    await service.getSettings();
    const second = await service.getSettings();

    expect(prisma.websiteSettings.findFirst).toHaveBeenCalledTimes(1);
    expect(second).toEqual({ id: 'settings-1', analyticsGAEnabled: false });
  });

  it('loads the website settings again after they were updated', async () => {
    await service.getSettings();
    await service.updateSettings({});
    await service.getSettings();

    expect(prisma.websiteSettings.findFirst).toHaveBeenCalledTimes(2);
  });

  it('stores the Umami website id', async () => {
    const off = { enabled: false, key: '' };

    await service.updateSettings({
      analytics: {
        googleAnalytics: off,
        googleTagManager: off,
        plausible: off,
        piwik: off,
        umami: {
          enabled: true,
          key: '4f4c5ea1-0000-4000-8000-000000000000',
        },
      },
    });

    expect(prisma.websiteSettings.update.mock.calls[0][0].data).toMatchObject({
      analyticsUmamiEnabled: true,
      analyticsUmamiId: '4f4c5ea1-0000-4000-8000-000000000000',
    });
  });
  it('stores the search params Umami must not receive', async () => {
    const off = { enabled: false, key: '' };

    await service.updateSettings({
      analytics: {
        googleAnalytics: off,
        googleTagManager: off,
        plausible: off,
        piwik: off,
        umami: {
          enabled: true,
          key: '4f4c5ea1-0000-4000-8000-000000000000',
          excludedSearchParams: ['mail', ' firstName ', '', 'mail'],
        },
      },
    });

    expect(prisma.websiteSettings.update.mock.calls[0][0].data).toMatchObject({
      analyticsUmamiExcludedSearchParams: ['mail', 'firstName'],
    });
  });

  it('keeps the excluded search params when none are sent', async () => {
    const off = { enabled: false, key: '' };

    await service.updateSettings({
      analytics: {
        googleAnalytics: off,
        googleTagManager: off,
        plausible: off,
        piwik: off,
        umami: { enabled: true, key: '4f4c5ea1-0000-4000-8000-000000000000' },
      },
    });

    expect(
      prisma.websiteSettings.update.mock.calls[0][0].data
        .analyticsUmamiExcludedSearchParams
    ).toBeUndefined();
  });

  describe('theme', () => {
    const SEND =
      'Send palette and typography as websiteSettings { theme } returns them, with your change; colors as #hex, e.g. "#006400".';
    const editorThemes = JSON.parse(
      readFileSync(join(__dirname, '__fixtures__/editor-themes.json'), 'utf8')
    ) as Record<'saved' | 'imported', Record<string, any>>;
    const editorTheme = () => structuredClone(editorThemes.saved);
    const refused = async (theme: unknown, message: string) => {
      await expect(
        service.updateSettings({ theme: theme as any })
      ).rejects.toThrow(`${message} ${SEND}`);
      expect(prisma.websiteSettings.update).not.toHaveBeenCalled();
    };

    it.each(['saved', 'imported'] as const)(
      'stores a theme as the editor sends it: %s',
      async kind => {
        await service.updateSettings({ theme: editorThemes[kind] as any });

        expect(prisma.websiteSettings.update.mock.calls[0][0].data.theme).toBe(
          editorThemes[kind]
        );
      }
    );

    it('stores a theme that sets only some colors, or none', async () => {
      await service.updateSettings({
        theme: {
          palette: {
            primary: { main: '#0B3D91', light: null },
            background: { paper: '#F7F7F2' },
            divider: null,
          },
          typography: {},
        } as any,
      });
      await service.updateSettings({
        theme: { palette: {}, typography: {} } as any,
      });

      expect(prisma.websiteSettings.update).toHaveBeenCalledTimes(2);
    });

    it.each(['#fff', '#006400', '#00640080', '#ABCDEF'])(
      'stores the color %s, which the editor accepts too',
      async color => {
        const theme = editorTheme();
        theme['palette'].primary.main = color;
        theme['palette'].divider = color;

        await service.updateSettings({ theme: theme as any });

        expect(prisma.websiteSettings.update).toHaveBeenCalled();
      }
    );

    it.each([
      ['only a palette', { palette: editorTheme()['palette'] }],
      ['only typography', { typography: editorTheme()['typography'] }],
      ['nothing', {}],
      ['more', { ...editorTheme(), components: {} }],
      ['a palette that is no object', { palette: '#006400', typography: {} }],
      ['typography that is a list', { palette: {}, typography: [] }],
    ])('refuses a theme that is not whole: %s', async (_, theme) => {
      await refused(
        theme,
        'The theme needs exactly palette and typography, both objects.'
      );
    });

    it.each([
      'darkgreen',
      '006400',
      '#00640',
      '#ffff',
      ' #006400',
      'rgb(0, 100, 0)',
      'rgba(0,0,0)',
      'hsl(1)',
      'rgb(foo)',
      'red; background: url(x)',
      '',
    ])(
      'refuses the color %j, which the website or the editor cannot read',
      async color => {
        const theme = editorTheme();
        theme['palette'].primary.main = color;

        await refused(
          theme,
          `theme.palette.primary.main: ${JSON.stringify(color)} is not a color the website can read.`
        );
      }
    );

    it('refuses a divider that is no color', async () => {
      const theme = editorTheme();
      theme['palette'].divider = { main: '#000000' };

      await refused(
        theme,
        'theme.palette.divider: {"main":"#000000"} is not a color the website can read.'
      );
    });

    it('refuses a color group that is no object', async () => {
      const theme = editorTheme();
      theme['palette'].primary = '#006400';

      await refused(
        theme,
        'theme.palette.primary must be an object such as {"main": "#006400"}.'
      );
    });

    it('refuses a "<" in the name of a color', async () => {
      const theme = editorTheme();
      theme['palette'].primary['</style>'] = '#000000';

      await refused(
        theme,
        'theme.palette.primary: <, {, } and ; may not be in the theme.'
      );
    });

    it('refuses a color the theme does not know', async () => {
      const theme = editorTheme();
      theme['palette'].grey = { 500: 'rgb(foo)' };

      await refused(
        theme,
        '"grey" is not a color of the theme. Colors: primary, secondary, accent, info, success, warning, error, background, text, divider.'
      );
    });

    it('refuses a font setting that is no object', async () => {
      const theme = editorTheme();
      theme['typography'].h1 = '"Lora"';

      await refused(
        theme,
        'theme.typography.h1 must be an object such as {"fontSize": "2rem"}.'
      );
    });

    it.each([
      '"</style><script>x</script>"',
      'Lora; } body { display: none',
      'Lora {',
    ])(
      'refuses %j, which would leave the style of the website',
      async fontFamily => {
        const theme = editorTheme();
        theme['typography'].allVariants.fontFamily = fontFamily;

        await refused(
          theme,
          'theme.typography.allVariants.fontFamily: <, {, } and ; may not be in the theme.'
        );
      }
    );

    it('refuses those characters in a name too', async () => {
      const theme = editorTheme();
      theme['typography'].h1['@media (min-width:600px) { body'] = {};

      await refused(
        theme,
        'theme.typography.h1: <, {, } and ; may not be in the theme.'
      );
    });

    it('refuses font settings nested deeper than a screen size', async () => {
      const theme = editorTheme();
      theme['typography'].h1['@media (min-width:600px)'] = {
        fontSize: { deeper: { still: '2rem' } },
      };

      await refused(
        theme,
        'theme.typography.h1.@media (min-width:600px).fontSize is nested too deeply.'
      );
    });

    it('leaves the theme alone when none is sent', async () => {
      await service.updateSettings({ fonts: [] });

      expect(
        prisma.websiteSettings.update.mock.calls[0][0].data.theme
      ).toBeUndefined();
    });
  });

  describe('fonts', () => {
    const SEND =
      'Send a Google font by its exact name as on fonts.google.com, e.g. "Playfair Display", with weights and styles it has; any other font needs an uploaded font file.';
    const { Regular, Medium, SemiBold, Bold, ExtraBold, Black, Variable } =
      FontWeight;
    const { normal, italic } = FontStyle;
    const google = (
      name: string,
      weight: FontWeight[] = [Regular],
      style: FontStyle[] = [normal]
    ) => ({ name, weight, style, documentId: null });
    const stored = (fonts: unknown[]) =>
      prisma.websiteSettings.findFirstOrThrow.mockResolvedValue({
        id: 'settings-1',
        fonts,
      });
    const refused = async (fonts: unknown[], message: string) => {
      await expect(
        service.updateSettings({ fonts: fonts as any })
      ).rejects.toThrow(message);
      await expect(
        service.updateSettings({ fonts: fonts as any })
      ).rejects.toThrow(SEND);
      expect(prisma.websiteSettings.update).not.toHaveBeenCalled();
    };

    it('stores Google fonts as the editor picks them, and uploaded fonts by any name', async () => {
      const fonts = [
        google(
          'Playfair Display',
          [Regular, Medium, SemiBold, Bold, ExtraBold, Black],
          [normal, italic]
        ),
        google('Lobster'),
        {
          name: 'Unsere Hausschrift!',
          weight: [Variable],
          style: [italic],
          documentId: 'document-1',
        },
      ];

      await service.updateSettings({ fonts });

      expect(prisma.websiteSettings.update.mock.calls[0][0].data.fonts).toBe(
        fonts
      );
    });

    it('refuses a Google font that does not exist, naming similar ones', async () => {
      await refused(
        [google('Robotoo')],
        'fonts: "Robotoo" is not a Google font. Similar: "Roboto"'
      );
    });

    it('refuses a Google font that is not spelt as Google spells it', async () => {
      await refused(
        [google('open sans')],
        'fonts: "open sans" is not a Google font. Similar: "Open Sans".'
      );
    });

    it('refuses a Google font without weights, which keeps all Google fonts from loading', async () => {
      await refused(
        [google('Roboto', [])],
        'fonts: "Roboto" needs at least one weight; without, the website loads none of its Google fonts.'
      );
    });

    it('refuses a weight or a style the font does not have', async () => {
      await refused(
        [google('Lobster', [Regular, Bold])],
        'fonts: "Lobster" has no weight Bold; it has Regular.'
      );
      await refused(
        [google('Lobster', [Regular], [normal, italic])],
        'fonts: "Lobster" has no italic.'
      );
    });

    it('keeps the fonts stored already, even one it would refuse now', async () => {
      stored([
        { name: 'Brandnew Sans', weight: ['Regular'], style: [normal] },
        google('Lobster'),
      ]);
      const fonts = [
        google('Brandnew Sans'),
        google('Lobster'),
        google('Inter'),
      ];

      await service.updateSettings({ fonts });

      expect(prisma.websiteSettings.update.mock.calls[0][0].data.fonts).toBe(
        fonts
      );
    });

    it('checks a stored font again once it changes', async () => {
      stored([google('Lobster')]);

      await refused(
        [google('Lobster', [Regular, Bold])],
        'fonts: "Lobster" has no weight Bold; it has Regular.'
      );
    });
  });
});
