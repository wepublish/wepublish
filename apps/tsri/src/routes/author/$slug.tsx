import styled from '@emotion/styled';
import { createFileRoute } from '@tanstack/react-router';
import { TsriAuthorLinks, tsriTheme as theme } from '@wepublish/tenant/tsri';
import { AuthorPage, authorRoute } from '@wepublish/utils/website/tanstack';

import { defaultHead, notFoundHead } from '../../integration/default-head';

const take = 12;

const TsriAuthorPage = styled(AuthorPage)`
  & > h2.MuiTypography-root {
    background-color: ${theme.palette.common.black};
    color: ${theme.palette.common.white};
    border-top-left-radius: 0.8rem;
    border-top-right-radius: 0.8rem;
    padding: 0.33rem 1rem;
    font-size: 1rem !important;
    line-height: 1.5rem !important;
    grid-column: -1 / 1;
    margin-bottom: ${theme.spacing(-5)};
  }

  ${TsriAuthorLinks} {
    grid-column: 1 / 2;
    grid-row: unset;
    justify-self: start;
  }
`;

export const Route = createFileRoute('/author/$slug')({
  ...authorRoute({ take }),
  component: () => (
    <TsriAuthorPage
      take={take}
      resetScroll={false}
    />
  ),
  // A 404 keeps the CMS 404 page's PageSEO title, the one next/head kept over _app.tsx's.
  head: ctx =>
    ctx.match.status === 'notFound' ? notFoundHead(ctx) : defaultHead(),
});
