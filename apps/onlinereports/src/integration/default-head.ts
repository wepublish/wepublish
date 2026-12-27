import { onlinereportsTenant } from '@wepublish/tenant/onlinereports';
import {
  FOUR_OH_FOUR_SLUG,
  JsonLdHeadContext,
  pageJsonLdHead,
} from '@wepublish/utils/website/tanstack';

// For routes without an SEO component: React 19 keeps the first of several <title>s, so the shell sets none.
export const defaultHead = () => ({
  meta: [{ title: onlinereportsTenant.builder.meta?.siteTitle }],
});

type NotFoundContext = JsonLdHeadContext & { match: { status?: string } };

const fourOhFourJsonLd = pageJsonLdHead({ slug: FOUR_OH_FOUR_SLUG });

// A 404 shows the CMS 404 page: next/head put its PageSEO JSON-LD into <head>, the Head shim drops it.
export const notFoundHead = (ctx: NotFoundContext) =>
  ctx.match.status === 'notFound' ? fourOhFourJsonLd(ctx) : {};

export const withNotFoundHead =
  <C, H extends object>(head: (ctx: C) => H) =>
  (ctx: C & NotFoundContext) => ({ ...head(ctx), ...notFoundHead(ctx) });
