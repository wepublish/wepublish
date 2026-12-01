import { css, GlobalStyles, Theme } from '@mui/material';

// The container stops growing at lg, as wide as the 10 columns of the design
const globalCSS = (theme: Theme) => css`
  :root {
    --breakpoint-width: 100%;

    ${theme.breakpoints.up('md')} {
      --breakpoint-width: ${theme.breakpoints.values.md}px;
      --container-max-width: ${theme.breakpoints.values.md}px;
    }
    ${theme.breakpoints.up('lg')} {
      --breakpoint-width: ${theme.breakpoints.values.lg}px;
      --container-max-width: ${theme.breakpoints.values.lg}px;
    }
  }

  // The website provider hyphenates every text, the design only where the
  // text says so (soft hyphens)
  body {
    hyphens: manual;
  }
`;

export const WepGlobalStyles = () => <GlobalStyles styles={globalCSS} />;
