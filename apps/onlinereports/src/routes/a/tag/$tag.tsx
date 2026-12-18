import { css } from '@emotion/react';
import styled from '@emotion/styled';
import { createFileRoute } from '@tanstack/react-router';
import { ArticleListWrapper } from '@wepublish/article/website';
import { ContentWrapperStyled } from '@wepublish/content/website';
import { TagTitle, TagTitleWrapper, TagWrapper } from '@wepublish/tag/website';
import {
  TagPage as TagPageDefault,
  tagRoute,
} from '@wepublish/utils/website/tanstack';

import { withNotFoundHead } from '../../../integration/default-head';

const TagArticleListWrapper = styled('div')`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing(2.5)};
  margin-top: ${({ theme }) => theme.spacing(4)};

  ${ContentWrapperStyled} {
    gap: ${({ theme }) => theme.spacing(3)};
    row-gap: ${({ theme }) => theme.spacing(3)};
  }
`;

const TagPage = styled(TagPageDefault)`
  ${TagWrapper} {
    ${({ theme }) => theme.breakpoints.up('md')} {
      gap: ${({ theme }) => theme.spacing(1.5)};
    }
  }

  ${TagTitleWrapper} {
    grid-column: -1/1;
    margin-top: ${({ theme }) => theme.spacing(1)};

    ${TagTitle} {
      ${({ theme }) => css(theme.typography.h1)};
    }
  }

  ${TagTitleWrapper} p {
    ${({ theme }) => css(theme.typography.subtitle1)}
  }

  ${ArticleListWrapper} {
    ${({ theme }) => theme.breakpoints.up('md')} {
      grid-column: -1/1;
    }
  }
`;

const route = tagRoute();

export const Route = createFileRoute('/a/tag/$tag')({
  ...route,
  head: withNotFoundHead(route.head),
  component: Tags,
});

function Tags() {
  return (
    <TagArticleListWrapper>
      <TagPage />
    </TagArticleListWrapper>
  );
}
