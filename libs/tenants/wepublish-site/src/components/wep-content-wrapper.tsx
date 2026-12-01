import styled from '@emotion/styled';
import {
  ImageBlockInnerWrapper,
  ImageBlockWrapper,
  YouTubeVideoBlockWrapper,
} from '@wepublish/block-content/website';
import { ContentWrapperStyled } from '@wepublish/content/website';

import { responsiveSpace } from './layout';

/**
 * Space between the blocks of a page. A block that sits closer to the one
 * above (or further away) subtracts it from its margin (see `blockSpace`).
 */
export const blockGap = 'var(--block-gap)';

export const WepContentWrapper = styled(ContentWrapperStyled)`
  ${({ theme }) =>
    responsiveSpace(theme, '--block-gap', theme.layout.space.block)}
  row-gap: ${blockGap};

  // Exception to the rule of no library selectors: these blocks have no
  // other hook. An image never wider than the column, even before it has
  // loaded (it would otherwise take the width of the original and push the
  // text out).
  ${ImageBlockWrapper}, ${ImageBlockInnerWrapper} {
    grid-template-columns: minmax(0, 1fr);
  }

  // Exception to the rule of no library selectors: the player is 300px wide
  // by default, too wide for the smallest phones
  ${YouTubeVideoBlockWrapper} {
    min-width: 0;
    max-width: 100%;
  }
`;
