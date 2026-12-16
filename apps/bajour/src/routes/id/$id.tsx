import { createFileRoute } from '@tanstack/react-router';
import { PageContainer } from '@wepublish/page/website';
import {
  pageByIdRoute,
  useRouteParams,
} from '@wepublish/utils/website/tanstack';

import { withFallbackHead } from '../../integration/default-head';
import { withBajourContainer } from '../../integration/with-container';

const route = pageByIdRoute();

export const Route = createFileRoute('/id/$id')({
  ...route,
  head: withFallbackHead(route.head),
  component: withBajourContainer(PageById),
});

function PageById() {
  const { id } = useRouteParams<{ id: string }>();

  return <PageContainer id={id} />;
}
