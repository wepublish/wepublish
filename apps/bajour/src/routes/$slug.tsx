import { createFileRoute } from '@tanstack/react-router';
import { PageContainer } from '@wepublish/page/website';
import {
  pageBySlugRoute,
  useRouteParams,
} from '@wepublish/utils/website/tanstack';

import { withFallbackHead } from '../integration/default-head';
import { withBajourContainer } from '../integration/with-container';

const route = pageBySlugRoute();

export const Route = createFileRoute('/$slug')({
  ...route,
  head: withFallbackHead(route.head),
  component: withBajourContainer(PageBySlug),
});

function PageBySlug() {
  const { slug } = useRouteParams<{ slug: string }>();

  return <PageContainer slug={slug} />;
}
