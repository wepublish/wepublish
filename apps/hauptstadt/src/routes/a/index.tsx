import { createFileRoute } from '@tanstack/react-router';
import {
  ArticleListPage,
  articleListRoute,
} from '@wepublish/utils/website/tanstack';
import { ContentWrapper } from '@wepublish/website/builder';

import { defaultHead } from '../../integration/default-head';

const TAKE = 30;

export const Route = createFileRoute('/a/')({
  ...articleListRoute({ take: TAKE }),
  component: ArticleList,
  head: defaultHead,
});

function ArticleList() {
  return (
    <ContentWrapper>
      <ArticleListPage
        take={TAKE}
        canonicalUrl="/a"
      />
    </ContentWrapper>
  );
}
