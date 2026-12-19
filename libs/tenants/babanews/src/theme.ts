import { createTheme } from '@mui/material';
import { theme as WePTheme } from '@wepublish/ui';

import {
  hankenGrotesk as hankenGroteskFaces,
  merriweather as merriweatherFaces,
} from './babanews-font-faces';

const {
  palette: { augmentColor },
} = createTheme();

// The faces are declared by `BabanewsFontFaces`, with the fallback metrics next/font computed.
const hankenGrotesk = {
  style: {
    fontFamily: `'${hankenGroteskFaces.family}','${hankenGroteskFaces.fallback}'`,
  },
};

const merriweather = {
  style: {
    fontFamily: `'${merriweatherFaces.family}','${merriweatherFaces.fallback}'`,
  },
};

const theme = createTheme(WePTheme, {
  typography: {
    h1: {
      fontFamily: [hankenGrotesk.style.fontFamily, 'sans-serif'].join(','),
    },
    h2: {
      fontFamily: [hankenGrotesk.style.fontFamily, 'sans-serif'].join(','),
    },
    h3: {
      fontFamily: [hankenGrotesk.style.fontFamily, 'sans-serif'].join(','),
    },
    h4: {
      fontFamily: [hankenGrotesk.style.fontFamily, 'sans-serif'].join(','),
    },
    h5: {
      fontFamily: [hankenGrotesk.style.fontFamily, 'sans-serif'].join(','),
    },
    h6: {
      fontFamily: [hankenGrotesk.style.fontFamily, 'sans-serif'].join(','),
    },
    body1: {
      fontFamily: [merriweather.style.fontFamily, 'sans-serif'].join(','),
    },
    body2: {
      fontFamily: [merriweather.style.fontFamily, 'sans-serif'].join(','),
    },
    button: {
      fontFamily: [merriweather.style.fontFamily, 'sans-serif'].join(','),
    },
    caption: {
      fontFamily: [merriweather.style.fontFamily, 'sans-serif'].join(','),
    },
    overline: {
      fontFamily: [merriweather.style.fontFamily, 'sans-serif'].join(','),
    },
    subtitle1: {
      fontFamily: [hankenGrotesk.style.fontFamily, 'sans-serif'].join(','),
    },
    subtitle2: {
      fontFamily: [hankenGrotesk.style.fontFamily, 'sans-serif'].join(','),
    },
    allVariants: {
      fontFamily: [merriweather.style.fontFamily, 'sans-serif'].join(','),
    },
  },
  palette: {
    primary: augmentColor({ color: { main: '#FF006B' } }), // pink e.g. header
    secondary: augmentColor({ color: { main: '#F5FF64' } }), // green e.g. banner
    info: augmentColor({ color: { main: '#7FFAB6' } }), // yellow e.g. details
    error: augmentColor({ color: { main: '#FF0D62' } }),
  },
});

export default theme;
