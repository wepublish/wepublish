import '@testing-library/jest-dom/vitest';

import type { MockedResponse } from '@apollo/client/testing';
import { screen, waitFor } from '@testing-library/react';
import {
  CreateNewsletterSenderDocument,
  NewsletterSenderDocument,
  NewsletterSmtpTls,
  UpdateNewsletterSenderDocument,
} from '@wepublish/editor/api';
import { renderFormRoutes } from '@wepublish/form/editor/testing';

import { NewsletterSenderPage } from './newsletterSenderPage';

const stored = {
  __typename: 'NewsletterSender' as const,
  id: 'sender-1',
  createdAt: '2026-12-01T00:00:00.000Z',
  modifiedAt: '2026-12-01T00:00:00.000Z',
  name: 'Brevo',
  relay: 'brevo',
  smtpHost: 'smtp-relay.brevo.com',
  smtpPort: 587,
  smtpTls: NewsletterSmtpTls.Starttls,
  smtpUser: 'relay@example.ch',
  isSmtpPasswordSet: true,
  fromName: 'Redaktion',
  fromAddress: 'newsletter@example.ch',
  replyToAddress: null,
  organisationName: 'Verlag AG',
  postalAddress: 'Hauptstrasse 1\n3000 Bern',
  phone: null,
  trackingBaseUrl: null,
  isWebhookSecretSet: true,
  webhookUrl: 'https://api.example.ch/newsletter-webhooks/sender-1',
  lastWebhookAt: '2026-12-14T18:03:00.000Z',
};

const senderQuery = (sender: typeof stored | null): MockedResponse => ({
  request: { query: NewsletterSenderDocument, variables: {} },
  result: { data: { __typename: 'Query', newsletterSender: sender } },
  maxUsageCount: Number.POSITIVE_INFINITY,
});

const sent: Record<string, unknown>[] = [];

const mutation = (
  query: MockedResponse['request']['query'],
  field: string
): MockedResponse => ({
  request: {
    query,
    variables: variables => {
      sent.push(variables);

      return true;
    },
  },
  result: { data: { __typename: 'Mutation', [field]: stored } },
  maxUsageCount: Number.POSITIVE_INFINITY,
});

const path = '/integrations/newsletter-sender';

const renderPage = (mocks: MockedResponse[]) =>
  renderFormRoutes(
    { [path]: <NewsletterSenderPage /> },
    { route: path, mocks }
  );

const field = (label: string) =>
  screen.getByRole<HTMLInputElement>('textbox', {
    name: new RegExp(`^integrations\\.newsletterSender\\.${label}`),
  });

const loaded = () =>
  waitFor(() => expect(field('smtpHost')).toBeInTheDocument());

beforeEach(() => {
  sent.length = 0;
});

describe('NewsletterSenderPage', () => {
  it('changes the stored sender and keeps the secrets left empty', async () => {
    const { user } = renderPage([
      senderQuery(stored),
      mutation(UpdateNewsletterSenderDocument, 'updateNewsletterSender'),
    ]);

    await waitFor(() => expect(field('smtpHost')).toHaveValue(stored.smtpHost));

    expect(
      await screen.findAllByPlaceholderText('integrations.secretStored')
    ).toHaveLength(2);

    await user.clear(field('fromName'));
    await user.type(field('fromName'), 'Abendausgabe');
    await user.click(screen.getByTestId('saveButton'));

    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toEqual({
      id: 'sender-1',
      input: {
        name: 'Brevo',
        smtpHost: 'smtp-relay.brevo.com',
        smtpPort: 587,
        smtpTls: NewsletterSmtpTls.Starttls,
        smtpUser: 'relay@example.ch',
        fromName: 'Abendausgabe',
        fromAddress: 'newsletter@example.ch',
        replyToAddress: null,
        organisationName: 'Verlag AG',
        postalAddress: 'Hauptstrasse 1\n3000 Bern',
        phone: null,
        trackingBaseUrl: null,
      },
    });
  });

  it('creates the sender when there is none yet', async () => {
    const { user } = renderPage([
      senderQuery(null),
      mutation(CreateNewsletterSenderDocument, 'createNewsletterSender'),
    ]);

    await loaded();

    expect(
      await screen.findAllByPlaceholderText('integrations.secretNotSet')
    ).toHaveLength(2);

    await user.type(field('smtpHost'), 'smtp-relay.brevo.com');
    // A password input is no textbox.
    await user.type(
      screen.getByLabelText(/^integrations\.newsletterSender\.smtpPassword/),
      'geheim'
    );
    await user.type(field('fromName'), 'Redaktion');
    await user.type(field('fromAddress'), 'newsletter@example.ch');
    await user.type(field('organisationName'), 'Verlag AG');
    await user.type(field('postalAddress'), 'Hauptstrasse 1');
    await user.click(screen.getByTestId('saveButton'));

    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toMatchObject({
      input: {
        smtpHost: 'smtp-relay.brevo.com',
        smtpPort: 587,
        smtpTls: NewsletterSmtpTls.Starttls,
        smtpPassword: 'geheim',
        fromName: 'Redaktion',
        fromAddress: 'newsletter@example.ch',
        organisationName: 'Verlag AG',
        postalAddress: 'Hauptstrasse 1',
      },
    });
  });

  it('shows the webhook address to register, and when the relay last called', async () => {
    renderPage([senderQuery(stored)]);

    await loaded();

    expect(
      await screen.findByDisplayValue(stored.webhookUrl)
    ).toBeInTheDocument();
    expect(
      screen.getByText('integrations.newsletterSender.webhookHint')
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', {
        name: 'integrations.newsletterSender.copyWebhookUrl',
      })
    ).toBeInTheDocument();
    expect(
      screen.getByText('integrations.newsletterSender.lastWebhookAt')
    ).toBeInTheDocument();
  });

  it('says the relay is read-only Brevo', async () => {
    renderPage([senderQuery(stored)]);

    await loaded();

    expect(
      screen.getByText('integrations.newsletterSender.relayInfo')
    ).toBeInTheDocument();
  });
});
