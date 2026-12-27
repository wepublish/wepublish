import { wepublishSiteTenant } from '@wepublish/tenant/wepublish-site';
import {
  ApolloRouterContext,
  FOUR_OH_FOUR_SLUG,
  JsonLdHeadContext,
  pageJsonLdHead,
} from '@wepublish/utils/website/tanstack';

// For routes without an SEO component: React 19 keeps the first of several <title>s, so the shell sets none.
export const defaultHead = () => ({
  meta: [{ title: wepublishSiteTenant.builder.meta?.siteTitle }],
});

// A head below /$locale: its match context carries the locale.
export type LocaleHeadContext<P> = {
  match: { context: ApolloRouterContext & { locale: string } };
  params: P;
};

type FallbackContext = { loaderData?: { missing?: boolean } };
type NotFoundContext = JsonLdHeadContext & { match: { status?: string } };

// _app.tsx's default title for content the CMS does not have; a 404 keeps the CMS 404 page's PageSEO title.
export const fallbackHead = ({ loaderData }: FallbackContext) =>
  loaderData?.missing ? defaultHead() : {};

const fourOhFourJsonLd = pageJsonLdHead({ slug: FOUR_OH_FOUR_SLUG });

// A 404 shows the CMS 404 page: next/head put its PageSEO JSON-LD into <head>, the Head shim drops it.
export const notFoundHead = (ctx: NotFoundContext) =>
  ctx.match.status === 'notFound' ? fourOhFourJsonLd(ctx) : {};

export const withNotFoundHead =
  <C, H extends object>(jsonLdHead: (ctx: C) => H) =>
  (ctx: C & NotFoundContext) => ({ ...jsonLdHead(ctx), ...notFoundHead(ctx) });

export const withFallbackHead =
  <C, H extends object>(jsonLdHead: (ctx: C) => H) =>
  (ctx: C & FallbackContext & NotFoundContext) => ({
    ...withNotFoundHead(jsonLdHead)(ctx),
    ...fallbackHead(ctx),
  });
