import {
  ApolloClient,
  ApolloLink,
  InMemoryCache,
  OperationVariables,
  TypedDocumentNode,
} from '@apollo/client';
import type { useMutation } from '@apollo/client/react';
import type { MockLink } from '@apollo/client/testing';
import {
  ChallengeDocument,
  ChallengeQuery,
  EngagementPromptsDocument,
  FullEngagementPromptFragment,
  CheckLoginOtpDocument,
  SessionInfoDocument,
  SessionInfoQuery,
  FullBannerFragment,
  FullPeerProfileFragment,
  FullSettingFragment,
  PeerProfileDocument,
  PrimaryBannerDocument,
  SessionOrigin,
  SettingListDocument,
} from '@wepublish/website/api';
import type { GraphQLFormattedError } from 'graphql';
import { mockChallenge } from './challenge';
import { mockPeerProfile } from './peer';

type VariableMatcher<TVariables> = (variables: TVariables) => boolean;

export type MockOperationOptions<TData, TVariables> = {
  variables?: TVariables | VariableMatcher<TVariables>;
  maxUsageCount?: number;
  delay?: number;
} & (
  | { data: TData; errors?: never }
  | { errors: ReadonlyArray<GraphQLFormattedError>; data?: never }
);

export const mockOperation = <
  TData,
  TVariables extends OperationVariables = OperationVariables,
>(
  query: TypedDocumentNode<TData, TVariables>,
  {
    variables,
    maxUsageCount,
    delay,
    ...result
  }: MockOperationOptions<TData, TVariables>
): MockLink.MockedResponse<TData, TVariables> => ({
  request: { query, variables },
  result: result.errors ? { errors: result.errors } : { data: result.data },
  maxUsageCount,
  ...(delay === undefined ? {} : { delay }),
});

export const anyVariables = () => true;

export const mockSettingListQuery = (settings: FullSettingFragment[] = []) =>
  mockOperation(SettingListDocument, {
    variables: anyVariables,
    maxUsageCount: Number.POSITIVE_INFINITY,
    data: { __typename: 'Query', settings },
  });

export const mockChallengeQuery = (
  challenge: ChallengeQuery['challenge'] = mockChallenge()
) =>
  mockOperation(ChallengeDocument, {
    variables: anyVariables,
    maxUsageCount: Number.POSITIVE_INFINITY,
    data: { __typename: 'Query', challenge },
  });

export const mockPrimaryBannerQuery = (
  primaryBanner: FullBannerFragment | null = null
) =>
  mockOperation(PrimaryBannerDocument, {
    variables: anyVariables,
    maxUsageCount: Number.POSITIVE_INFINITY,
    data: { __typename: 'Query', primaryBanner },
  });

export const mockEngagementPromptsQuery = (
  engagementPrompts: FullEngagementPromptFragment[] = []
) =>
  mockOperation(EngagementPromptsDocument, {
    variables: anyVariables,
    maxUsageCount: Number.POSITIVE_INFINITY,
    data: { __typename: 'Query', engagementPrompts },
  });

export const mockPeerProfileQuery = (
  peerProfile: FullPeerProfileFragment = mockPeerProfile()
) =>
  mockOperation(PeerProfileDocument, {
    variables: anyVariables,
    maxUsageCount: Number.POSITIVE_INFINITY,
    data: { __typename: 'Query', peerProfile },
  });

export const mockCheckLoginOtpQuery = (checkLoginOtp = false) =>
  mockOperation(CheckLoginOtpDocument, {
    variables: anyVariables,
    maxUsageCount: Number.POSITIVE_INFINITY,
    data: { __typename: 'Query', checkLoginOtp },
  });

export const mockSessionInfoQuery = (
  overrides: Partial<SessionInfoQuery['sessionInfo']> = {}
) =>
  mockOperation(SessionInfoDocument, {
    variables: anyVariables,
    maxUsageCount: Number.POSITIVE_INFINITY,
    data: {
      __typename: 'Query',
      sessionInfo: {
        __typename: 'SessionInfo',
        origin: SessionOrigin.Password,
        restricted: false,
        placeholderEmail: false,
        secondFactor: 'none',
        canReplaceEmail: false,
        createdAt: '2026-01-01T00:00:00.000Z',
        expiresAt: '2030-01-01T00:00:00.000Z',
        ...overrides,
      },
    },
  });

export const mockMutationResult = <TData>(
  overrides: Partial<
    Pick<useMutation.Result<TData>, 'data' | 'error' | 'loading' | 'called'>
  > = {}
): useMutation.Result<TData> => ({
  data: undefined,
  error: undefined,
  loading: false,
  called: false,
  client: new ApolloClient({
    cache: new InMemoryCache(),
    link: ApolloLink.empty(),
  }),
  reset: () => undefined,
  ...overrides,
});
