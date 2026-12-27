import styled from '@emotion/styled';
import { createFileRoute } from '@tanstack/react-router';
import { SearchPage, searchRoute } from '@wepublish/utils/website/tanstack';

import { defaultHead } from '../integration/default-head';

const TsriSearchPage = styled(SearchPage)`
  padding-top: calc(var(--navbar-height) / 2);

  & > h1.MuiTypography-root {
    display: none;
  }
`;

export const Route = createFileRoute('/search')({
  ...searchRoute(),
  component: TsriSearchPage,
  head: defaultHead,
});
