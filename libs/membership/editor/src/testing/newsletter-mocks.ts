import type { MockLink } from '@apollo/client/testing';
import {
  AddNewsletterSubscriberDocument,
  type AddNewsletterSubscriberMutation,
  type AddNewsletterSubscriberMutationVariables,
  BackfillNewsletterListDocument,
  type BackfillNewsletterListMutation,
  CreateNewsletterListDocument,
  type CreateNewsletterListMutation,
  type CreateNewsletterListMutationVariables,
  DeleteNewsletterListDocument,
  type DeleteNewsletterListMutation,
  type FullNewsletterListFragment,
  type FullNewsletterSubscriberFragment,
  NewsletterListDocument,
  NewsletterListLockedDisplay,
  type NewsletterListQuery,
  NewsletterListsDocument,
  type NewsletterListsQuery,
  NewsletterSubscriberCountsDocument,
  type NewsletterSubscriberCountsQuery,
  NewsletterSubscriberDocument,
  type NewsletterSubscriberQuery,
  NewsletterSubscriberSource,
  NewsletterSubscriberStatus,
  NewsletterSubscribersDocument,
  type NewsletterSubscribersQuery,
  type NewsletterSubscribersQueryVariables,
  RemoveNewsletterSubscriberDocument,
  type RemoveNewsletterSubscriberMutation,
  type RemoveNewsletterSubscriberMutationVariables,
  UpdateNewsletterListDocument,
  type UpdateNewsletterListMutation,
  type UpdateNewsletterListMutationVariables,
} from '@wepublish/editor/api';
import type { AuthContextState } from '@wepublish/ui/editor';
import type { GraphQLFormattedError } from 'graphql';

type Mock = MockLink.MockedResponse;

const timestamp = '2026-01-01T00:00:00.000Z';

export const wireFormat = <T>(value: T): T => JSON.parse(JSON.stringify(value));

export function newsletterListFixture(
  overrides: Partial<FullNewsletterListFragment> = {}
): FullNewsletterListFragment {
  return {
    __typename: 'NewsletterList',
    id: 'list-1',
    createdAt: timestamp,
    modifiedAt: timestamp,
    name: 'Morgenbriefing',
    slug: 'morgenbriefing',
    description: null,
    active: true,
    requiresSubscription: false,
    anyMemberPlan: false,
    autoSubscribe: true,
    lockedDisplay: NewsletterListLockedDisplay.Teaser,
    lockedText: null,
    lockedLinkUrl: null,
    memberPlans: [],
    ...overrides,
  };
}

export function subscriberFixture(
  overrides: Partial<FullNewsletterSubscriberFragment> = {}
): FullNewsletterSubscriberFragment {
  return {
    __typename: 'NewsletterSubscriber',
    id: 'subscriber-1',
    source: NewsletterSubscriberSource.Self,
    status: NewsletterSubscriberStatus.Subscribed,
    receiving: true,
    subscribedAt: '2026-01-05T00:00:00.000Z',
    confirmedAt: '2026-01-05T00:00:00.000Z',
    unsubscribedAt: null,
    user: {
      __typename: 'SensitiveDataUser',
      id: 'user-1',
      name: 'Muster',
      firstName: 'Anna',
      email: 'anna@example.com',
    },
    ...overrides,
  };
}

export const sessionWith = (...permissions: string[]): AuthContextState => ({
  session: {
    email: 'editor@example.com',
    sessionToken: 'session-token',
    sessionRoles: [
      {
        __typename: 'UserRole',
        id: 'newsletter-role',
        name: 'newsletter-role',
        description: null,
        systemRole: false,
        permissions: permissions.map(id => ({
          __typename: 'Permission' as const,
          id,
          description: id,
          deprecated: false,
        })),
      },
    ],
  },
});

export function newsletterListsMock(lists: FullNewsletterListFragment[]): Mock {
  const data: NewsletterListsQuery = {
    __typename: 'Query',
    newsletterLists: lists,
  };

  return {
    request: { query: NewsletterListsDocument },
    maxUsageCount: Number.POSITIVE_INFINITY,
    result: { data },
  };
}

export function newsletterListMock(
  list: FullNewsletterListFragment,
  delay?: number
): Mock {
  const data: NewsletterListQuery = {
    __typename: 'Query',
    newsletterList: list,
  };

  return {
    request: { query: NewsletterListDocument, variables: { id: list.id } },
    maxUsageCount: Number.POSITIVE_INFINITY,
    result: { data },
    delay,
  };
}

export function createNewsletterListMock(
  onRequest: (variables: CreateNewsletterListMutationVariables) => void,
  errors?: readonly GraphQLFormattedError[]
): Mock {
  return {
    request: { query: CreateNewsletterListDocument, variables: () => true },
    maxUsageCount: Number.POSITIVE_INFINITY,
    result: (variables: CreateNewsletterListMutationVariables) => {
      onRequest(wireFormat(variables));

      if (errors) {
        return { errors };
      }

      const data: CreateNewsletterListMutation = {
        __typename: 'Mutation',
        createNewsletterList: newsletterListFixture({
          id: 'list-new',
          name: variables.name,
          slug: variables.slug,
        }),
      };

      return { data };
    },
  };
}

export function updateNewsletterListMock(
  onRequest: (variables: UpdateNewsletterListMutationVariables) => void,
  stored: FullNewsletterListFragment,
  errors?: readonly GraphQLFormattedError[]
): Mock {
  return {
    request: { query: UpdateNewsletterListDocument, variables: () => true },
    maxUsageCount: Number.POSITIVE_INFINITY,
    result: (variables: UpdateNewsletterListMutationVariables) => {
      onRequest(wireFormat(variables));

      if (errors) {
        return { errors };
      }

      const data: UpdateNewsletterListMutation = {
        __typename: 'Mutation',
        updateNewsletterList: {
          ...stored,
          name: variables.name ?? stored.name,
          slug: variables.slug ?? stored.slug,
          requiresSubscription:
            variables.requiresSubscription ?? stored.requiresSubscription,
        },
      };

      return { data };
    },
  };
}

export function deleteNewsletterListMock(
  onRequest: (id: string) => void
): Mock {
  return {
    request: { query: DeleteNewsletterListDocument, variables: () => true },
    maxUsageCount: Number.POSITIVE_INFINITY,
    result: ({ id }: { id: string }) => {
      onRequest(id);

      const data: DeleteNewsletterListMutation = {
        __typename: 'Mutation',
        deleteNewsletterList: { __typename: 'NewsletterList', id },
      };

      return { data };
    },
  };
}

export function backfillNewsletterListMock(
  onRequest: (id: string) => void,
  added = 0,
  errors?: readonly GraphQLFormattedError[]
): Mock {
  return {
    request: { query: BackfillNewsletterListDocument, variables: () => true },
    maxUsageCount: Number.POSITIVE_INFINITY,
    result: ({ id }: { id: string }) => {
      onRequest(id);

      if (errors) {
        return { errors };
      }

      const data: BackfillNewsletterListMutation = {
        __typename: 'Mutation',
        backfillNewsletterList: added,
      };

      return { data };
    },
  };
}

export function newsletterSubscribersMock(
  subscribers: FullNewsletterSubscriberFragment[],
  onRequest: (variables: NewsletterSubscribersQueryVariables) => void = () =>
    undefined
): Mock {
  return {
    request: { query: NewsletterSubscribersDocument, variables: () => true },
    maxUsageCount: Number.POSITIVE_INFINITY,
    result: (variables: NewsletterSubscribersQueryVariables) => {
      onRequest(wireFormat(variables));

      const skip = variables.skip ?? 0;
      const take = variables.take ?? subscribers.length;
      const nodes = subscribers.slice(skip, skip + take);
      const data: NewsletterSubscribersQuery = {
        __typename: 'Query',
        newsletterSubscribers: {
          __typename: 'PaginatedNewsletterSubscribers',
          totalCount: subscribers.length,
          nodes,
          pageInfo: {
            __typename: 'PageInfo',
            hasPreviousPage: skip > 0,
            hasNextPage: skip + take < subscribers.length,
          },
        },
      };

      return { data };
    },
  };
}

export function newsletterSubscriberCountsMock({
  subscribed = 0,
  pending = 0,
  unsubscribed = 0,
}: {
  subscribed?: number;
  pending?: number;
  unsubscribed?: number;
}): Mock {
  const data: NewsletterSubscriberCountsQuery = {
    __typename: 'Query',
    newsletterSubscriberCounts: {
      __typename: 'NewsletterSubscriberCounts',
      subscribed,
      pending,
      unsubscribed,
    },
  };

  return {
    request: {
      query: NewsletterSubscriberCountsDocument,
      variables: () => true,
    },
    maxUsageCount: Number.POSITIVE_INFINITY,
    result: { data },
  };
}

export function newsletterSubscriberMock(
  subscriber: FullNewsletterSubscriberFragment | null
): Mock {
  const data: NewsletterSubscriberQuery = {
    __typename: 'Query',
    newsletterSubscriber: subscriber,
  };

  return {
    request: { query: NewsletterSubscriberDocument, variables: () => true },
    maxUsageCount: Number.POSITIVE_INFINITY,
    result: { data },
  };
}

export function addNewsletterSubscriberMock(
  onRequest: (variables: AddNewsletterSubscriberMutationVariables) => void,
  subscriber: FullNewsletterSubscriberFragment,
  errors?: readonly GraphQLFormattedError[]
): Mock {
  return {
    request: { query: AddNewsletterSubscriberDocument, variables: () => true },
    maxUsageCount: Number.POSITIVE_INFINITY,
    result: (variables: AddNewsletterSubscriberMutationVariables) => {
      onRequest(wireFormat(variables));

      if (errors) {
        return { errors };
      }

      const data: AddNewsletterSubscriberMutation = {
        __typename: 'Mutation',
        addNewsletterSubscriber: subscriber,
      };

      return { data };
    },
  };
}

export function removeNewsletterSubscriberMock(
  onRequest: (variables: RemoveNewsletterSubscriberMutationVariables) => void,
  subscriber: FullNewsletterSubscriberFragment
): Mock {
  return {
    request: {
      query: RemoveNewsletterSubscriberDocument,
      variables: () => true,
    },
    maxUsageCount: Number.POSITIVE_INFINITY,
    result: (variables: RemoveNewsletterSubscriberMutationVariables) => {
      onRequest(wireFormat(variables));

      const data: RemoveNewsletterSubscriberMutation = {
        __typename: 'Mutation',
        removeNewsletterSubscriber: {
          ...subscriber,
          status: NewsletterSubscriberStatus.Unsubscribed,
        },
      };

      return { data };
    },
  };
}
