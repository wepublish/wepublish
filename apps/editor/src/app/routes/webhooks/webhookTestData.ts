import {
  type FullWebhookDeliveryFragment,
  type FullWebhookEndpointFragment,
  type WebhookEventTypesQuery,
  WebhookDeliveryFailureReason,
  WebhookDeliveryStatus,
  WebhookEndpointStatus,
} from '@wepublish/editor/api';
import {
  type Permission,
  CanGetWebhooks,
  CanManageWebhooks,
} from '@wepublish/permissions';
import type { AuthContextState } from '@wepublish/ui/editor';

/** Shared by the webhook specs; not part of the app. */
export const sessionWith = (permissions: Permission[]): AuthContextState => ({
  session: {
    email: 'editor@example.com',
    sessionToken: 'session-token',
    sessionRoles: [
      {
        __typename: 'UserRole',
        id: 'role',
        name: 'role',
        description: null,
        systemRole: false,
        permissions: permissions.map(permission => ({
          __typename: 'Permission' as const,
          ...permission,
        })),
      },
    ],
  },
});

export const manager = sessionWith([CanGetWebhooks, CanManageWebhooks]);
export const reader = sessionWith([CanGetWebhooks]);

export const endpoint = (
  change: Partial<FullWebhookEndpointFragment> = {}
): FullWebhookEndpointFragment => ({
  __typename: 'WebhookEndpoint',
  id: 'endpoint-1',
  createdAt: '2026-12-01T08:00:00.000Z',
  modifiedAt: '2026-12-01T08:00:00.000Z',
  url: 'https://crm.example/hooks',
  description: 'CRM',
  eventTypes: ['article.published'],
  includePersonalData: false,
  status: WebhookEndpointStatus.Active,
  statusReason: null,
  failingSince: null,
  apiTokenId: null,
  createdById: 'user-1',
  createdBy: { __typename: 'User', id: 'user-1', name: 'Ada Lovelace' },
  notifyUserIds: [],
  notifyUsers: [],
  ...change,
});

export const eventTypes: WebhookEventTypesQuery['webhookEventTypes'] = [
  {
    __typename: 'WebhookEventTypeInfo',
    type: 'article.published',
    description: 'An article became public.',
    permission: 'CAN_GET_ARTICLE',
    permitted: true,
    example: { id: 'article-1', title: 'Example' },
  },
  {
    __typename: 'WebhookEventTypeInfo',
    type: 'page.published',
    description: 'A page became public.',
    permission: 'CAN_GET_PAGE',
    permitted: true,
    example: { id: 'page-1' },
  },
  {
    __typename: 'WebhookEventTypeInfo',
    type: 'invoice.paid',
    description: 'An invoice was paid.',
    permission: 'CAN_GET_INVOICE',
    permitted: false,
    example: { invoiceId: 'invoice-1' },
  },
];

export const delivery = (
  change: Partial<FullWebhookDeliveryFragment> = {}
): FullWebhookDeliveryFragment => ({
  __typename: 'WebhookDelivery',
  id: 'delivery-1',
  createdAt: '2026-12-07T08:00:00.000Z',
  completedAt: '2026-12-07T08:00:05.000Z',
  status: WebhookDeliveryStatus.Failed,
  failureReason: WebhookDeliveryFailureReason.Exhausted,
  lastError: null,
  attemptCount: 1,
  nextAttemptAt: null,
  messageId: 'msg_event-1',
  endpointId: 'endpoint-1',
  endpoint: {
    __typename: 'WebhookEndpoint',
    id: 'endpoint-1',
    url: 'https://crm.example/hooks',
    status: WebhookEndpointStatus.Active,
  },
  event: {
    __typename: 'WebhookEvent',
    id: 'event-1',
    createdAt: '2026-12-07T08:00:00.000Z',
    type: 'article.published',
    payload: { id: 'article-1', title: 'Hello' },
    isTest: false,
  },
  attempts: [
    {
      __typename: 'WebhookAttempt',
      id: 'attempt-1',
      startedAt: '2026-12-07T08:00:01.000Z',
      durationMs: 420,
      responseStatus: 500,
      responseBody: 'Internal Server Error',
      error: null,
    },
  ],
  ...change,
});
