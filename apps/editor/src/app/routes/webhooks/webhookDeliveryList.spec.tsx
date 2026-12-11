import type { MockLink } from '@apollo/client/testing';
import { screen, waitFor, within } from '@testing-library/react';
import {
  type FullWebhookDeliveryFragment,
  RedeliverFailedWebhookDeliveriesDocument,
  RedeliverWebhookDeliveryDocument,
  WebhookDeliveryListDocument,
  WebhookDeliveryStatus,
  WebhookEndpointListDocument,
} from '@wepublish/editor/api';
import { renderFormRoutes } from '@wepublish/form/editor/testing';
import { type AuthContextState, AuthContext } from '@wepublish/ui/editor';
import type { ReactNode } from 'react';

import { WebhookDeliveryList } from './webhookDeliveryList';
import { delivery, endpoint, manager, reader } from './webhookTestData';

const calls = vi.fn<(operation: string, variables: unknown) => void>();

const answer = (
  query: MockLink.MockedResponse['request']['query'],
  operation: string,
  data: (variables: Record<string, unknown>) => Record<string, unknown>
): MockLink.MockedResponse => ({
  request: { query, variables: () => true },
  maxUsageCount: Number.POSITIVE_INFINITY,
  result: (variables: Record<string, unknown>) => {
    calls(operation, JSON.parse(JSON.stringify(variables ?? {})));

    return { data: data(variables) };
  },
});

const renderDeliveries = (
  route = '/webhooks/deliveries',
  {
    deliveries = [delivery()],
    session = manager,
  }: {
    deliveries?: FullWebhookDeliveryFragment[];
    session?: AuthContextState;
  } = {}
) =>
  renderFormRoutes(
    { '/webhooks/deliveries': <WebhookDeliveryList /> },
    {
      route,
      mocks: [
        answer(WebhookDeliveryListDocument, 'list', () => ({
          webhookDeliveries: {
            __typename: 'PaginatedWebhookDeliveries',
            nodes: deliveries,
            pageInfo: {
              __typename: 'PageInfo',
              startCursor: null,
              endCursor: null,
              hasNextPage: false,
              hasPreviousPage: false,
            },
            totalCount: deliveries.length,
          },
        })),
        answer(WebhookEndpointListDocument, 'endpoints', () => ({
          webhookEndpoints: [endpoint()],
        })),
        answer(RedeliverWebhookDeliveryDocument, 'redeliver', () => ({
          redeliverWebhookDelivery: delivery({
            status: WebhookDeliveryStatus.Pending,
          }),
        })),
        answer(RedeliverFailedWebhookDeliveriesDocument, 'redeliverFailed', () => ({
          redeliverFailedWebhookDeliveries: 4,
        })),
      ],
      wrapper: ({ children }: { children: ReactNode }) => (
        <AuthContext.Provider value={session}>{children}</AuthContext.Provider>
      ),
    }
  );

const called = (operation: string) =>
  calls.mock.calls.filter(([name]) => name === operation).map(([, v]) => v);

beforeEach(() => {
  calls.mockClear();
});

describe('WebhookDeliveryList', () => {
  it('lists deliveries with their state, event and receiver', async () => {
    renderDeliveries();

    const row = (await screen.findByText('article.published')).closest(
      'tr'
    ) as HTMLElement;

    expect(
      within(row).getByText('webhooks.deliveryStatus.failed')
    ).toBeInTheDocument();
    expect(
      within(row).getByText('https://crm.example/hooks')
    ).toBeInTheDocument();
    expect(within(row).getByText('500')).toBeInTheDocument();
  });

  it('marks a test event', async () => {
    renderDeliveries(undefined, {
      deliveries: [
        delivery({ event: { ...delivery().event, isTest: true } }),
      ],
    });

    expect(
      await screen.findByText('webhooks.deliveries.test')
    ).toBeInTheDocument();
  });

  it('reads the endpoint to show from the address', async () => {
    renderDeliveries('/webhooks/deliveries?endpoint=endpoint-1');

    await waitFor(() =>
      expect(called('list')[0]).toMatchObject({ endpointId: 'endpoint-1' })
    );
  });

  it('opens a delivery with its message id, payload and every attempt', async () => {
    const { user } = renderDeliveries();

    await user.click(
      await screen.findByRole('button', { name: 'webhooks.deliveries.details' })
    );

    const dialog = await screen.findByRole('dialog');

    expect(within(dialog).getByText('msg_event-1')).toBeInTheDocument();
    expect(within(dialog).getByText(/"title": "Hello"/)).toBeInTheDocument();
    expect(within(dialog).getByText('Internal Server Error')).toBeInTheDocument();
    expect(
      within(dialog).getByText('webhooks.deliveries.attemptLine')
    ).toBeInTheDocument();
  });

  it('sends a delivery again from its details', async () => {
    const { user } = renderDeliveries();

    await user.click(
      await screen.findByRole('button', { name: 'webhooks.deliveries.details' })
    );
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', {
        name: 'webhooks.deliveries.redeliver',
      })
    );

    await waitFor(() =>
      expect(called('redeliver')).toEqual([{ id: 'delivery-1' }])
    );
  });

  it('shows why nothing was sent, and no resend, once the endpoint is deleted', async () => {
    const { user } = renderDeliveries(undefined, {
      deliveries: [
        delivery({
          endpoint: null,
          attempts: [],
          lastError: 'Endpoint endpoint-1 was deleted',
        }),
      ],
    });

    const row = (await screen.findByText('article.published')).closest(
      'tr'
    ) as HTMLElement;

    expect(
      within(row).getByText('webhooks.deliveries.endpointDeleted')
    ).toBeInTheDocument();

    await user.click(
      within(row).getByRole('button', { name: 'webhooks.deliveries.details' })
    );

    const dialog = await screen.findByRole('dialog');

    expect(
      within(dialog).getByText('Endpoint endpoint-1 was deleted')
    ).toBeInTheDocument();
    expect(
      within(dialog).queryByRole('button', {
        name: 'webhooks.deliveries.redeliver',
      })
    ).not.toBeInTheDocument();
  });

  it('offers to resend what was delivered', async () => {
    const { user } = renderDeliveries(undefined, {
      deliveries: [delivery({ status: WebhookDeliveryStatus.Succeeded })],
    });

    await user.click(
      await screen.findByRole('button', { name: 'webhooks.deliveries.details' })
    );

    expect(
      within(await screen.findByRole('dialog')).getByRole('button', {
        name: 'webhooks.deliveries.redeliver',
      })
    ).toBeInTheDocument();
  });

  it('does not offer to resend what is still on its way', async () => {
    const { user } = renderDeliveries(undefined, {
      deliveries: [delivery({ status: WebhookDeliveryStatus.Pending })],
    });

    await user.click(
      await screen.findByRole('button', { name: 'webhooks.deliveries.details' })
    );

    expect(
      within(await screen.findByRole('dialog')).queryByRole('button', {
        name: 'webhooks.deliveries.redeliver',
      })
    ).not.toBeInTheDocument();
  });

  it('sends every failed delivery of the chosen endpoint again', async () => {
    const { user } = renderDeliveries(
      '/webhooks/deliveries?endpoint=endpoint-1'
    );

    await user.click(
      await screen.findByRole('button', {
        name: 'webhooks.deliveries.redeliverFailed',
      })
    );

    await waitFor(() => expect(called('redeliverFailed')).toHaveLength(1));
    expect(called('redeliverFailed')[0]).toMatchObject({ id: 'endpoint-1' });
    expect(
      await screen.findByText('webhooks.deliveries.redeliveredCount')
    ).toBeInTheDocument();
  });

  it('offers no bulk resend without an endpoint, and none to a reader', async () => {
    const all = renderDeliveries();

    await screen.findByText('article.published');
    expect(
      screen.queryByRole('button', {
        name: 'webhooks.deliveries.redeliverFailed',
      })
    ).not.toBeInTheDocument();
    all.unmount();

    renderDeliveries('/webhooks/deliveries?endpoint=endpoint-1', {
      session: reader,
    });

    await screen.findByText('article.published');
    expect(
      screen.queryByRole('button', {
        name: 'webhooks.deliveries.redeliverFailed',
      })
    ).not.toBeInTheDocument();
  });
});
