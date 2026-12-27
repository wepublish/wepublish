import { css, Global } from '@emotion/react';
import { createFileRoute } from '@tanstack/react-router';
import { tsriTheme as theme } from '@wepublish/tenant/tsri';
import { TagPage, tagRoute } from '@wepublish/utils/website/tanstack';

import { withNotFoundHead } from '../../../integration/default-head';

const route = tagRoute();

export const Route = createFileRoute('/a/tag/$tag')({
  ...route,
  head: withNotFoundHead(route.head),
  component: TsriTagPage,
});

function TsriTagPage() {
  return (
    <>
      <Global
        styles={css`
          .tsri-tag-page {
            padding-top: ${theme.spacing(1.5)};
          }
        `}
      />
      <TagPage className="tsri-tag-page" />
    </>
  );
}
