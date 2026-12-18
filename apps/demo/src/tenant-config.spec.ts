import { ThemeOptions } from '@mui/material';

import { demoConfig } from './tenant-config';

describe('demoConfig', () => {
  it('titles the site as pages/_app.tsx did', () => {
    expect(demoConfig.builder.meta?.siteTitle).toBe('We.Publish');
  });

  it('keeps the default translations', () => {
    expect(demoConfig.translations).toEqual({ lng: 'de' });
  });

  it('layers the CMS theme over the minimal theme', () => {
    const theme = demoConfig.createTheme({
      palette: { primary: { main: '#123456' } },
    } as ThemeOptions);

    expect(theme.palette.primary.main).toBe('#123456');
  });
});
