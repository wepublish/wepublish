import type { MockLink } from '@apollo/client/testing';
import { screen, waitFor, within } from '@testing-library/react';
import {
  type FullWebhookEndpointFragment,
  CreateWebhookEndpointDocument,
  DeleteWebhookEndpointDocument,
  PauseWebhookEndpointDocument,
  ResumeWebhookEndpointDocument,
  RotateWebhookEndpointSecretDocument,
  SendWebhookTestEventDocument,
  UpdateWebhookEndpointDocument,
  WebhookEndpointDocument,
  WebhookEndpointListDocument,
  WebhookEndpointStatus,
  WebhookEventTypesDocument,
  WebhookNotifiableUsersDocument,
} from '@wepublish/editor/api';
import { getFieldByLabel, renderFormRoutes } from '@wepublish/form/editor/testing';
import { type AuthContextState, AuthContext } from '@wepublish/ui/editor';
import type { ReactNode } from 'react';

import { WebhookEndpointList } from './webhookEndpointList';
import {
  delivery,
  endpoint,
  eventTypes,
  manager,
  reader,
} from './webhookTestData';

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

const mocksFor = (endpoints: FullWebhookEndpointFragment[]) => [
  answer(WebhookEndpointListDocument, 'list', () => ({
    webhookEndpoints: endpoints,
  })),
  answer(WebhookEventTypesDocument, 'eventTypes', () => ({
    webhookEventTypes: eventTypes,
  })),
  answer(WebhookNotifiableUsersDocument, 'notifiable', () => ({
    webhookNotifiableUsers: [
      { __typename: 'User', id: 'user-1', name: 'Ada Lovelace' },
      { __typename: 'User', id: 'user-2', name: 'Grace Hopper' },
    ],
  })),
  answer(WebhookEndpointDocument, 'endpoint', ({ id }) => ({
    webhookEndpoint: endpoints.find(row => row.id === id) ?? endpoint(),
  })),
  answer(CreateWebhookEndpointDocument, 'create', variables => ({
    createWebhookEndpoint: {
      __typename: 'WebhookEndpointWithSecret',
      secret: 'whsec_created',
      endpoint: endpoint({ id: 'endpoint-new', ...variables }),
    },
  })),
  answer(UpdateWebhookEndpointDocument, 'update', variables => ({
    updateWebhookEndpoint: endpoint(variables),
  })),
  answer(DeleteWebhookEndpointDocument, 'delete', ({ id }) => ({
    deleteWebhookEndpoint: { __typename: 'WebhookEndpoint', id },
  })),
  answer(PauseWebhookEndpointDocument, 'pause', () => ({
    pauseWebhookEndpoint: endpoint({ status: WebhookEndpointStatus.Paused }),
  })),
  answer(ResumeWebhookEndpointDocument, 'resume', () => ({
    resumeWebhookEndpoint: endpoint(),
  })),
  answer(RotateWebhookEndpointSecretDocument, 'rotate', () => ({
    rotateWebhookEndpointSecret: {
      __typename: 'WebhookEndpointWithSecret',
      secret: 'whsec_rotated',
      endpoint: endpoint(),
    },
  })),
  answer(SendWebhookTestEventDocument, 'test', () => ({
    sendWebhookTestEvent: delivery(),
  })),
];

const renderWebhooks = (
  route: string,
  {
    endpoints = [endpoint()],
    session = manager,
  }: {
    endpoints?: FullWebhookEndpointFragment[];
    session?: AuthContextState;
  } = {}
) =>
  renderFormRoutes(
    {
      '/webhooks': <WebhookEndpointList />,
      '/webhooks/create': <WebhookEndpointList />,
      '/webhooks/edit/:id': <WebhookEndpointList />,
    },
    {
      route,
      mocks: mocksFor(endpoints),
      wrapper: ({ children }: { children: ReactNode }) => (
        <AuthContext.Provider value={session}>{children}</AuthContext.Provider>
      ),
    }
  );

const drawer = () =>
  document.querySelector<HTMLElement>('.MuiDrawer-paper') as HTMLElement;

const called = (operation: string) =>
  calls.mock.calls.filter(([name]) => name === operation).map(([, v]) => v);

beforeEach(() => {
  calls.mockClear();
});

describe('WebhookEndpointList', () => {
  it('lists each endpoint with its state, events and who it sends for', async () => {
    renderWebhooks('/webhooks');

    const row = (await screen.findByText('https://crm.example/hooks')).closest(
      'tr'
    ) as HTMLElement;

    expect(within(row).getByText('webhooks.status.active')).toBeInTheDocument();
    expect(within(row).getByText('CRM')).toBeInTheDocument();
    expect(within(row).getByText('article.published')).toBeInTheDocument();
    expect(within(row).getByText('Ada Lovelace')).toBeInTheDocument();
  });

  it('says why the system paused an endpoint', async () => {
    const { user } = renderWebhooks('/webhooks', {
      endpoints: [
        endpoint({
          status: WebhookEndpointStatus.Paused,
          statusReason: 'The user who created the endpoint is inactive.',
        }),
      ],
    });

    await user.hover(await screen.findByText('webhooks.status.paused'));

    expect(
      await screen.findByText('The user who created the endpoint is inactive.')
    ).toBeInTheDocument();
  });

  it('marks an endpoint that sends names and email addresses', async () => {
    renderWebhooks('/webhooks', {
      endpoints: [endpoint({ includePersonalData: true })],
    });

    expect(
      await screen.findByText('webhooks.overview.personalData')
    ).toBeInTheDocument();
  });

  it('creates an endpoint and shows its signing secret once', async () => {
    const { user } = renderWebhooks('/webhooks/create');

    await user.type(
      getFieldByLabel('webhooks.panels.url*'),
      'https://new.example/hooks'
    );
    await user.type(
      getFieldByLabel('webhooks.panels.description'),
      'Newsletter'
    );
    await user.click(getFieldByLabel('webhooks.panels.eventTypes'));
    await user.click(
      await screen.findByRole('option', { name: 'page.published' })
    );
    await user.keyboard('{Escape}');
    await user.click(getFieldByLabel('webhooks.panels.notifyUsers'));
    await user.click(
      await screen.findByRole('option', { name: 'Grace Hopper' })
    );
    await user.click(screen.getByTestId('saveButton'));

    await waitFor(() => expect(called('create')).toHaveLength(1));
    expect(called('create')[0]).toStrictEqual({
      url: 'https://new.example/hooks',
      description: 'Newsletter',
      eventTypes: ['page.published'],
      includePersonalData: false,
      notifyUserIds: ['user-2'],
    });
    expect(
      await within(drawer()).findByText('whsec_created')
    ).toBeInTheDocument();
    expect(
      within(drawer()).getByText('webhooks.panels.secretWarning')
    ).toBeInTheDocument();
  });

  it('only offers the event types the reader may subscribe to', async () => {
    const { user } = renderWebhooks('/webhooks/create');

    await user.click(getFieldByLabel('webhooks.panels.eventTypes'));

    await screen.findByRole('option', { name: 'article.published' });
    expect(
      screen.getAllByRole('option').map(option => option.textContent)
    ).toEqual(['article.published', 'page.published']);
  });

  it('warns while names and email addresses are switched on', async () => {
    const { user } = renderWebhooks('/webhooks/create');

    expect(
      screen.queryByText('webhooks.panels.personalDataNotice')
    ).not.toBeInTheDocument();

    await user.click(
      screen.getByRole('switch', {
        name: /webhooks\.panels\.includePersonalData/,
      })
    );

    expect(
      await screen.findByText('webhooks.panels.personalDataNotice')
    ).toBeInTheDocument();
  });

  it('saves a changed description of an existing endpoint', async () => {
    const { user } = renderWebhooks('/webhooks/edit/endpoint-1');
    const description = () => getFieldByLabel('webhooks.panels.description');

    await waitFor(() => expect(description()).toHaveValue('CRM'));
    await user.type(description(), ' v2');
    await user.click(screen.getByTestId('saveButton'));

    await waitFor(() => expect(called('update')).toHaveLength(1));
    expect(called('update')[0]).toStrictEqual({
      id: 'endpoint-1',
      url: 'https://crm.example/hooks',
      description: 'CRM v2',
      eventTypes: ['article.published'],
      notifyUserIds: [],
    });
  });

  it('offers the personal-data choice only for a new endpoint', async () => {
    renderWebhooks('/webhooks/edit/endpoint-1');

    await waitFor(() =>
      expect(getFieldByLabel('webhooks.panels.description')).toHaveValue('CRM')
    );
    expect(
      screen.queryByRole('switch', {
        name: /webhooks\.panels\.includePersonalData/,
      })
    ).not.toBeInTheDocument();
  });

  it('pauses an active endpoint and resumes a paused one', async () => {
    const active = renderWebhooks('/webhooks');

    await active.user.click(
      await screen.findByRole('button', { name: 'webhooks.overview.pause' })
    );
    await waitFor(() =>
      expect(called('pause')).toEqual([{ id: 'endpoint-1' }])
    );
    active.unmount();

    const paused = renderWebhooks('/webhooks', {
      endpoints: [endpoint({ status: WebhookEndpointStatus.Paused })],
    });

    await paused.user.click(
      await screen.findByRole('button', { name: 'webhooks.overview.resume' })
    );
    await waitFor(() =>
      expect(called('resume')).toEqual([{ id: 'endpoint-1' }])
    );
  });

  it('replaces the signing secret after a confirmation and shows the new one once', async () => {
    const { user } = renderWebhooks('/webhooks');

    await user.click(
      await screen.findByRole('button', {
        name: 'webhooks.overview.rotateSecret',
      })
    );

    const dialog = await screen.findByRole('dialog');

    expect(called('rotate')).toEqual([]);
    await user.click(
      within(dialog).getByRole('button', { name: 'webhooks.panels.rotate' })
    );

    expect(await within(dialog).findByText('whsec_rotated')).toBeVisible();
    expect(called('rotate')).toEqual([{ id: 'endpoint-1' }]);
  });

  it('sends a test event of a type the endpoint subscribes to', async () => {
    const { user } = renderWebhooks('/webhooks', {
      endpoints: [
        endpoint({ eventTypes: ['article.published', 'page.published'] }),
      ],
    });

    await user.click(
      await screen.findByRole('button', { name: 'webhooks.overview.sendTest' })
    );

    const dialog = await screen.findByRole('dialog');

    await user.click(within(dialog).getByRole('combobox'));
    await user.click(
      await screen.findByRole('option', { name: 'page.published' })
    );
    await user.click(
      within(dialog).getByRole('button', { name: 'webhooks.panels.send' })
    );

    await waitFor(() =>
      expect(called('test')).toEqual([
        { id: 'endpoint-1', eventType: 'page.published' },
      ])
    );
    expect(
      await screen.findByText('webhooks.panels.testQueued')
    ).toBeInTheDocument();
  });

  it('deletes an endpoint after a confirmation', async () => {
    const { user } = renderWebhooks('/webhooks');

    await user.click(
      await screen.findByRole('button', { name: 'webhooks.overview.delete' })
    );
    expect(called('delete')).toEqual([]);

    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', {
        name: 'webhooks.panels.confirmDelete',
      })
    );

    await waitFor(() =>
      expect(called('delete')).toEqual([{ id: 'endpoint-1' }])
    );
  });

  it('gives a reader nothing to change', async () => {
    renderWebhooks('/webhooks', { session: reader });

    await screen.findByText('https://crm.example/hooks');

    expect(
      screen.queryByRole('link', { name: 'webhooks.overview.create' })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'webhooks.overview.pause' })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'webhooks.overview.delete' })
    ).not.toBeInTheDocument();
  });
});
