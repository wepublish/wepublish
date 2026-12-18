import type {
  ErrorEvent,
  SamplingContext,
  TracesSamplerSamplingContext,
} from '@sentry/core';
import { getServerConfig } from '@wepublish/utils';

const MCP_PATH = /^\/(?:mcp|oauth)(?:\/|$)|^\/\.well-known\/oauth-/;

const pathOf = (url: unknown) => {
  if (typeof url !== 'string') {
    return undefined;
  }

  try {
    return new URL(url, 'http://host').pathname;
  } catch {
    return undefined;
  }
};

const isMcpPath = (url: unknown) => MCP_PATH.test(pathOf(url) ?? '');

/** /mcp and its OAuth server: tokens, codes, tool inputs and outputs. */
const isMcpTraffic = ({
  name,
  attributes,
  normalizedRequest,
}: SamplingContext) =>
  [
    normalizedRequest?.url,
    attributes?.['url.path'],
    attributes?.['http.target'],
    attributes?.['url.full'],
    attributes?.['http.url'],
    name.split(' ')[1],
  ].some(isMcpPath);

export const getApiConfig = () => {
  const config = getServerConfig();

  return {
    ...config,
    tracesSampler: (context: TracesSamplerSamplingContext) =>
      isMcpTraffic(context) ? 0 : config.tracesSampler(context),
    beforeSend: (event: ErrorEvent): ErrorEvent | null => {
      const url = event.request?.url;

      if (!isMcpPath(url)) {
        return event;
      }

      // an error inside a tool may quote what it was asked or answered
      if (/^\/mcp(?:\/|$)/.test(pathOf(url) ?? '')) {
        return null;
      }

      const { origin, pathname } = new URL(url as string, 'http://host');

      return {
        ...event,
        request: { url: `${origin}${pathname}`, method: event.request?.method },
      };
    },
  };
};
