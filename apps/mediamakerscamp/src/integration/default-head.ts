import {
  FOUR_OH_FOUR_SLUG,
  JsonLdHeadContext,
  pageJsonLdHead,
} from '@wepublish/utils/website/tanstack';

import { mediamakerscampConfig } from '../tenant-config';

// For routes without an SEO component: React 19 keeps the first of several <title>s, so the shell sets none.
export const defaultHead = () => ({
  meta: [{ title: mediamakerscampConfig.builder.meta?.siteTitle }],
});

type NotFoundContext = JsonLdHeadContext & { match: { status?: string } };

type HeadContext = NotFoundContext & {
  loaderData?: { missing?: boolean };
};

const fourOhFourJsonLd = pageJsonLdHead({ slug: FOUR_OH_FOUR_SLUG });

// A 404 shows the CMS 404 page: next/head put its PageSEO JSON-LD into <head>, the Head shim drops it.
export const notFoundHead = (ctx: NotFoundContext) =>
  ctx.match.status === 'notFound' ? fourOhFourJsonLd(ctx) : {};

// A 404 is titled by the CMS 404 page's PageSEO, like on Next.
export const pageHead = (ctx: NotFoundContext) =>
  ctx.match.status === 'notFound' ? notFoundHead(ctx) : defaultHead();

// Content routes: the SEO component titles the content, _app.tsx's default covered its absence.
export const fallbackHead = ({ loaderData }: HeadContext) =>
  loaderData?.missing ? defaultHead() : {};

// The route's JSON-LD head; the fallback title and the 404 page's JSON-LD go next to it.
export const withFallbackHead =
  <C, H extends object>(jsonLdHead: (ctx: C) => H) =>
  (ctx: C & HeadContext) => ({
    ...jsonLdHead(ctx),
    ...fallbackHead(ctx),
    ...notFoundHead(ctx),
  });

export const withNotFoundHead =
  <C, H extends object>(head: (ctx: C) => H) =>
  (ctx: C & NotFoundContext) => ({ ...head(ctx), ...notFoundHead(ctx) });
