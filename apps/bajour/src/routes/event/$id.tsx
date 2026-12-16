import { createFileRoute } from '@tanstack/react-router';
import { EventContainer } from '@wepublish/event/website';
import { eventRoute, useRouteParams } from '@wepublish/utils/website/tanstack';

import { withNotFoundHead } from '../../integration/default-head';
import { withBajourContainer } from '../../integration/with-container';

const route = eventRoute();

export const Route = createFileRoute('/event/$id')({
  ...route,
  head: withNotFoundHead(route.head),
  component: withBajourContainer(EventById),
});

function EventById() {
  const { id } = useRouteParams<{ id: string }>();

  return <EventContainer id={id} />;
}
