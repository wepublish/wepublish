// The apps resolve this lib through path mapping, so the ambient module
// declaration is only reachable through an explicit reference.
// eslint-disable-next-line @typescript-eslint/triple-slash-reference
/// <reference path="../apollo-upload-client.d.ts" />
import {
  ApolloClient,
  ApolloLink,
  HttpLink,
  InMemoryCache,
} from '@apollo/client';
import { ApolloProvider } from '@apollo/client/react';
import { RemoveTypenameFromVariablesLink } from '@apollo/client/link/remove-typename';
import { readSessionToken } from '@wepublish/authentication/website/session';
import UploadHttpLink from 'apollo-upload-client/UploadHttpLink.mjs';

import { ComponentType, createElement, memo } from 'react';
import possibleTypes from './possible-types';
import { queryErrorLink } from './query-errors';

export { queryErrorLink, setQueryErrorHandler } from './query-errors';
export type { QueryErrorHandler } from './query-errors';

export enum ElementID {
  Settings = 'settings',
  ReactRoot = 'react-root',
}

export interface ClientSettings {
  apiURL: string;
  collabURL?: string;
  wepOneURL: string;
  medium?: string;
  peerByDefault: boolean;
  imgMinSizeToCompress: number;
  sentryDSN?: string;
  appName?: string;
  appEnvironment?: string;
  editorURL?: string;
}

export const EditorAuthTokenStorageKey = 'auth.editor-token';

export enum LocalStorageKey {
  ImageListLayout = 'imageListLayout',
  AudienceDashboardFilter = 'audienceDashboardFilter',
}

const authLink = new ApolloLink((operation, forward) => {
  const token = readSessionToken(EditorAuthTokenStorageKey);
  const context = operation.getContext();

  operation.setContext({
    headers: {
      authorization: token ? `Bearer ${token}` : '',
      preview: 'preview',
      ...context.headers,
    },
    credentials: 'include',
    ...context,
  });

  return forward(operation);
});

let settings: ClientSettings;

type RuntimeEnv = Partial<Record<string, string>>;

const settingsFromRuntimeEnv = (env: RuntimeEnv): ClientSettings => ({
  apiURL: env.API_URL ?? '',
  collabURL: env.COLLAB_URL || undefined,
  wepOneURL: env.WEP_ONE_URL || 'https://one-admin.wepublish.cloud',
  medium: (env.APP_NAME || '').toLowerCase(),
  peerByDefault: false,
  imgMinSizeToCompress:
    env.IMG_MIN_SIZE_TO_COMPRESS ? parseInt(env.IMG_MIN_SIZE_TO_COMPRESS) : 10,
  sentryDSN: env.SENTRY_DSN || '',
  appName: env.APP_NAME || '',
  appEnvironment: env.APP_ENVIRONMENT || '',
  editorURL: env.EDITOR_URL || '',
});

export function getSettings(): ClientSettings {
  if (!settings) {
    const defaultSettings = {
      apiURL: process.env.API_URL || 'http://localhost:4000',
      collabURL: process.env.COLLAB_URL || 'ws://localhost:4300/local',
      wepOneURL: 'https://one-admin.wepublish.cloud',
      medium: '',
      imgMinSizeToCompress: 10,
      sentryDSN: '',
      appName: '',
      appEnvironment: '',
    };

    const runtimeEnv = (window as Window & { PUBLIC_ENV?: RuntimeEnv })
      .PUBLIC_ENV;
    const settingsJson = document.getElementById(ElementID.Settings);

    if (runtimeEnv?.API_URL) {
      settings = settingsFromRuntimeEnv(runtimeEnv);
    } else {
      settings =
        settingsJson ? JSON.parse(settingsJson.textContent!) : defaultSettings;
    }
  }

  return settings;
}

let client: ApolloClient;

const isFile = (value: unknown): boolean =>
  Boolean(
    (typeof File !== 'undefined' && value instanceof File) ||
    (typeof Blob !== 'undefined' && value instanceof Blob) ||
    (value && typeof value === 'object' && Object.values(value).some(isFile))
  );

export function getApiClientV2() {
  const { apiURL } = getSettings();

  if (!client) {
    // If operation is uploading a file, use the upload link, else use the normal http link
    const httpLink = ApolloLink.split(
      ({ variables }) => isFile(variables),
      new UploadHttpLink({
        uri: `${apiURL}/v1`,
      }),
      new HttpLink({ uri: `${apiURL}/v1` })
    );

    client = new ApolloClient({
      link: queryErrorLink
        .concat(authLink)
        .concat(new RemoveTypenameFromVariablesLink({}))
        .concat(httpLink),

      cache: new InMemoryCache({
        possibleTypes: possibleTypes.possibleTypes,
      }),

      defaultOptions: {
        query: {
          fetchPolicy: 'network-only',
        },
        watchQuery: {
          fetchPolicy: 'network-only',
          refetchOn: false,
        },
      },
    });
  }

  return client;
}

export const createWithV2ApiClient = <P extends object>(
  ControlledComponent: ComponentType<P>
) =>
  memo<P>(props => {
    return (
      <ApolloProvider client={client}>
        {createElement(ControlledComponent, props as P)}
      </ApolloProvider>
    );
  });
