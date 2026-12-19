import { getArticleSEO } from '@wepublish/article/website';
import { getEventSEO } from '@wepublish/event/website';
import { getPageSEO } from '@wepublish/page/website';
import { getTagSEO } from '@wepublish/tag/website';
import {
  ArticleDocument,
  ArticleQuery,
  EventDocument,
  EventQuery,
  PageDocument,
  PageQuery,
  TagDocument,
  TagQuery,
  TagType,
} from '@wepublish/website/api';

import type { ApolloRouterContext } from '../apollo';

/**
 * JSON-LD for the route's `head()`, so it lands in `<head>` like it does
 * through `next/head` on the Next tenants.
 *
 * The schema is read back from the router's Apollo cache, which the loader
 * filled, rather than returned by the loader: loader data is serialised into
 * the page for hydration, and the article schema carries the whole article
 * text. On the client the cache is restored (`apolloRouterOptions.hydrate`)
 * before the router computes the head, so both sides produce the same tags.
 *
 * The variables must be exactly the loader's, or the read misses and the page
 * goes without JSON-LD. The `Head` shim drops the copy the SEO components
 * render, so a route that shows content without one of these heads has none.
 */
export type JsonLdHeadContext = { match: { context: ApolloRouterContext } };

/**
 * A head script, not `meta: [{ 'script:ld+json': … }]`: the router renders
 * that too, but its types for `meta` only allow `<meta>` props. Head script
 * children go into the HTML as they are, so whatever could end the tag is
 * written as a JSON unicode escape (the same escaping TanStack applies to
 * `script:ld+json`).
 */
const jsonLdHead = (schema: object | undefined) => ({
  scripts:
    schema ?
      [{ type: 'application/ld+json', children: serializeJsonLd(schema) }]
    : [],
});

const serializeJsonLd = (schema: object) =>
  JSON.stringify(schema).replace(
    /[<>&\u2028\u2029]/g,
    char => `\\u${char.charCodeAt(0).toString(16).padStart(4, '0')}`
  );

export const articleJsonLd = (
  { apolloClient }: ApolloRouterContext,
  variables: { slug?: string; id?: string }
) => {
  const data = apolloClient.readQuery<ArticleQuery>({
    query: ArticleDocument,
    variables,
  });

  return jsonLdHead(
    data?.article ? getArticleSEO(data.article).schema : undefined
  );
};

export const pageJsonLd = (
  { apolloClient }: ApolloRouterContext,
  variables: { slug?: string; id?: string }
) => {
  const data = apolloClient.readQuery<PageQuery>({
    query: PageDocument,
    variables,
  });

  return jsonLdHead(data?.page ? getPageSEO(data.page).schema : undefined);
};

export const eventJsonLd = (
  { apolloClient }: ApolloRouterContext,
  variables: { id: string }
) => {
  const data = apolloClient.readQuery<EventQuery>({
    query: EventDocument,
    variables,
  });

  return jsonLdHead(data?.event ? getEventSEO(data.event).schema : undefined);
};

export const tagJsonLd = (
  { apolloClient }: ApolloRouterContext,
  { tag }: { tag: string }
) => {
  const data = apolloClient.readQuery<TagQuery>({
    query: TagDocument,
    variables: { tag, type: TagType.Article },
  });

  return jsonLdHead(data?.tag ? getTagSEO(data.tag).schema : undefined);
};

/**
 * For a tenant route with its own loader that shows a CMS page with a fixed
 * slug (`/mitmachen`, `/newsletter`):
 *
 * ```ts
 * head: pageJsonLdHead({ slug: 'mitmachen' }),
 * ```
 */
export const pageJsonLdHead =
  (variables: { slug?: string; id?: string }) =>
  ({ match }: JsonLdHeadContext) =>
    pageJsonLd(match.context, variables);
