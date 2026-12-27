import { createServerFn } from '@tanstack/react-start';
import { runContentQueries } from '@wepublish/utils/website/tanstack/server';
import {
  EventListDocument,
  EventListQueryVariables,
} from '@wepublish/website/api';

export const loadEventList = createServerFn({ method: 'GET' })
  .validator((variables: EventListQueryVariables) => variables)
  .handler(async ({ data }) => ({
    apollo: await runContentQueries(client =>
      client.query({ query: EventListDocument, variables: data })
    ),
  }));
