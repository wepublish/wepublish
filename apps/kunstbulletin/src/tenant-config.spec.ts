import { ThemeOptions } from '@mui/material';

import { kunstbulletinConfig } from './tenant-config';

describe('kunstbulletinConfig', () => {
  it('titles the site as master and production do', () => {
    expect(kunstbulletinConfig.builder.meta?.siteTitle).toBe('We.Publish');
  });

  it('keeps the default translations', () => {
    expect(kunstbulletinConfig.translations).toEqual({ lng: 'de' });
  });

  it('layers the CMS theme over the minimal theme', () => {
    const theme = kunstbulletinConfig.createTheme({
      palette: { primary: { main: '#123456' } },
    } as ThemeOptions);

    expect(theme.palette.primary.main).toBe('#123456');
  });
});
