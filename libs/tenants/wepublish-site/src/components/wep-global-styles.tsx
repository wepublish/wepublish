import { css, GlobalStyles, Theme } from '@mui/material';

// The container stops growing at lg, as wide as the 10 columns of the design,
// and grows once more from xxxl (--content-max-width, see contentMaxWidth)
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
    ${theme.breakpoints.up('xxxl')} {
      --breakpoint-width: ${theme.layout.wideContentWidth}px;
      --container-max-width: ${theme.layout.wideContentWidth}px;
      --content-max-width: ${theme.layout.wideContentWidth}px;
    }
  }

  // The website provider hyphenates every text, the design only where the
  // text says so (soft hyphens)
  body {
    hyphens: manual;
  }
`;

export const WepGlobalStyles = () => <GlobalStyles styles={globalCSS} />;
