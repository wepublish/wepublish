import { CSSObject } from '@emotion/react';
import styled from '@emotion/styled';

/** The widest a text column of a break block gets (778px in the Figma design) */
export const breakTextMaxWidth = 778;

/** The title, the text and the button of a break block, left aligned */
export const BreakContent = styled('div')`
  display: grid;
  justify-items: start;
`;

/** The title of a break block, in the size of `level` */
export const BreakTitle = styled('h2', {
  shouldForwardProp: prop => prop !== 'level',
})<{ level: 'h2' | 'h3' }>`
  ${({ theme, level }) => theme.typography[level] as CSSObject}
  margin: 0;
`;

/** The rich text of a break block, `space` (theme.spacing factor) below the title */
export const BreakText = styled('div', {
  shouldForwardProp: prop => prop !== 'space',
})<{ space: number }>`
  margin-top: ${({ theme, space }) => theme.spacing(space)};

  // Rich text, which the tenant does not render itself: no margin around the
  // paragraphs (the gutter of the rich text between them still applies)
  & p {
    margin: 0;
  }
`;
