import { ThemeOptions } from '@mui/material';

import { mediamakerscampConfig } from './tenant-config';

describe('mediamakerscampConfig', () => {
  it('titles the site as pages/_app.tsx did', () => {
    expect(mediamakerscampConfig.builder.meta?.siteTitle).toBe(
      'Media Makers Camp'
    );
  });

  it('keeps the default translations', () => {
    expect(mediamakerscampConfig.translations).toEqual({ lng: 'de' });
  });

  it('layers the CMS theme over the minimal theme', () => {
    const theme = mediamakerscampConfig.createTheme({
      palette: { primary: { main: '#3a1518' } },
    } as ThemeOptions);

    expect(theme.palette.primary.main).toBe('#3a1518');
  });
});
