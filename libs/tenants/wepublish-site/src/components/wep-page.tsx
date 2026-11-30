import styled from '@emotion/styled';
import { GlobalStyles } from '@mui/material';
import { ContentWidthProvider } from '@wepublish/content/website';
import { Page } from '@wepublish/page/website';
import { BuilderPageProps } from '@wepublish/website/builder';

/**
 * The container of <main> as wide as the page, so that each block can take
 * its own column (see `MainSpacer`). Exception to the rule of no library
 * selectors: the container is set in _app.tsx, which renders no hook for it.
 */
export const fullWidthMain = (
  <GlobalStyles
    styles={{
      'main > .MuiContainer-root': {
        maxWidth: 'initial',
        paddingLeft: 0,
        paddingRight: 0,
      },
    }}
  />
);

const StyledWepPage = styled(Page)`
  padding-bottom: ${({ theme }) => theme.spacing(12)};
`;

export const WepPage = (props: BuilderPageProps) => {
  return (
    <ContentWidthProvider fullWidth>
      {fullWidthMain}

      <StyledWepPage {...props} />
    </ContentWidthProvider>
  );
};
