import { createFileRoute } from '@tanstack/react-router';
import {
  jwtSearchSchema,
  SubscribePage,
  subscribeRouteLoader,
} from '@wepublish/utils/website/tanstack';

import { defaultHead } from '../integration/default-head';
import { withBajourContainer } from '../integration/with-container';

// Only jwt is validated: SubscribePage reads the rest raw, and z.string() would reject ?userId=123.
export const Route = createFileRoute('/mitmachen')({
  validateSearch: jwtSearchSchema,
  loaderDeps: ({ search: { jwt } }) => ({ jwt }),
  loader: subscribeRouteLoader,
  component: withBajourContainer(Mitmachen),
  head: defaultHead,
});

function Mitmachen() {
  return <SubscribePage fields={['firstName']} />;
}
