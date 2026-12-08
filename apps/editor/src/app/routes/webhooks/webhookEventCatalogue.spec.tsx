import { screen, within } from '@testing-library/react';
import { WebhookEventTypesDocument } from '@wepublish/editor/api';
import { renderFormRoutes } from '@wepublish/form/editor/testing';
import { AuthContext } from '@wepublish/ui/editor';
import type { ReactNode } from 'react';

import { WebhookEventCatalogue } from './webhookEventCatalogue';
import { eventTypes, reader } from './webhookTestData';

describe('WebhookEventCatalogue', () => {
  it('describes every event with an example and says which the reader may not subscribe to', async () => {
    renderFormRoutes(
      { '/webhooks/events': <WebhookEventCatalogue /> },
      {
        route: '/webhooks/events',
        mocks: [
          {
            request: { query: WebhookEventTypesDocument },
            result: { data: { webhookEventTypes: eventTypes } },
          },
        ],
        wrapper: ({ children }: { children: ReactNode }) => (
          <AuthContext.Provider value={reader}>{children}</AuthContext.Provider>
        ),
      }
    );

    const article = (
      await screen.findByRole('heading', { name: 'article.published' })
    ).closest('article') as HTMLElement;
    const invoice = screen
      .getByRole('heading', { name: 'invoice.paid' })
      .closest('article') as HTMLElement;

    expect(
      within(article).getByText('An article became public.')
    ).toBeInTheDocument();
    expect(within(article).getByText(/"title": "Example"/)).toBeInTheDocument();
    expect(
      within(article).queryByText('webhooks.events.notPermitted')
    ).not.toBeInTheDocument();
    expect(
      within(invoice).getByText('webhooks.events.notPermitted')
    ).toBeInTheDocument();
    expect(within(invoice).getByText('CAN_GET_INVOICE')).toBeInTheDocument();
  });
});
