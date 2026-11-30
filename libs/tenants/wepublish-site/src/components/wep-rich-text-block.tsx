import { CSSObject } from '@emotion/react';
import styled from '@emotion/styled';
import { RichTextBlock } from '@wepublish/block-content/website';

/**
 * A quote in the text highlights a passage: in the size of H3 and wider than
 * the text around it (the column of the quote instead of the text).
 *
 * Exception to the rule of no element selectors: the rich text renders the
 * HTML of the editor, which the tenant does not render itself.
 */
export const WepRichTextBlock = styled(RichTextBlock)`
  & blockquote {
    margin: ${({ theme }) => theme.spacing(5, 0)};

    ${({ theme }) => theme.breakpoints.up('md')} {
      margin: ${({ theme }) => theme.spacing(10)}
        calc(
          100% *
            ${({ theme }) =>
              -(theme.layout.columns.quote - theme.layout.columns.text) /
              2 /
              theme.layout.columns.text}
        );
    }

    ${({ theme }) => theme.breakpoints.up('lg')} {
      margin-block: ${({ theme }) => theme.spacing(15)};
    }
  }

  & blockquote > p {
    ${({ theme }) => theme.typography.h3 as CSSObject}
    margin: 0;
  }
`;
