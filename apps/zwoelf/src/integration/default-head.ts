import { zwoelfConfig } from '@wepublish/tenant/zwoelf';
import {
  FOUR_OH_FOUR_SLUG,
  JsonLdHeadContext,
  pageJsonLdHead,
} from '@wepublish/utils/website/tanstack';

/**
 * The `<title>` for routes that have no SEO component to set one.
 *
 * Next rendered a default title from `_app.tsx`, so `/a`, `/author`, `/search`
 * and friends all came out as the bare site title. Nothing here can do that
 * globally: React 19 hoists every `<title>` it renders without deduplicating,
 * and the browser takes the *first* in document order — a default in the
 * shell would therefore beat `PageSEO`/`ArticleSEO` on the routes that do set
 * one. Hence per route, only where nothing else will.
 */
export const defaultHead = () => ({
  meta: [{ title: zwoelfConfig.builder.meta?.siteTitle }],
});

type FallbackContext = { loaderData?: unknown };
type NotFoundContext = JsonLdHeadContext & { match: { status?: string } };

// _app.tsx's default title for content the CMS does not have; a 404 keeps the CMS 404 page's PageSEO title.
export const fallbackHead = ({ loaderData }: FallbackContext) =>
  (loaderData as { missing?: boolean } | undefined)?.missing ?
    defaultHead()
  : {};

const fourOhFourJsonLd = pageJsonLdHead({ slug: FOUR_OH_FOUR_SLUG });

// A 404 shows the CMS 404 page: next/head put its PageSEO JSON-LD into <head>, the Head shim drops it.
export const notFoundHead = (ctx: NotFoundContext) =>
  ctx.match.status === 'notFound' ? fourOhFourJsonLd(ctx) : {};

// A route that always sets the site title: a 404 gets the CMS 404 page's head instead.
export const defaultOrNotFoundHead = (ctx: NotFoundContext) =>
  ctx.match.status === 'notFound' ? notFoundHead(ctx) : defaultHead();

// The factory's head() carries the JSON-LD; the 404 page's and the fallback title go next to it.
export const withFallbackHead =
  <C, H extends object>(jsonLdHead: (ctx: C) => H) =>
  (ctx: C & FallbackContext & NotFoundContext) => ({
    ...jsonLdHead(ctx),
    ...notFoundHead(ctx),
    ...fallbackHead(ctx),
  });
