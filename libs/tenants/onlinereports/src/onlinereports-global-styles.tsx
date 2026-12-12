import { css, GlobalStyles } from '@mui/material';

import { OnlineReportsFontFaces } from './onlinereports-font-faces';

const globalCSS = css`
  html {
    hyphenate-limit-chars: auto 8 8;
    -webkit-hyphenate-limit-before: 8;
    -webkit-hyphenate-limit-after: 8;
  }
`;

export const OnlineReportsGlobalStyles = () => (
  <>
    <OnlineReportsFontFaces />
    <GlobalStyles styles={globalCSS} />
  </>
);
