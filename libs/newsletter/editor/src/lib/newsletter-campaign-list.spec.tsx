import type { MockedResponse } from '@apollo/client/testing';
import { MockedProvider } from '@apollo/client/testing/react';
import { createTheme, ThemeProvider } from '@mui/material';
import { fireEvent, render, screen, within } from '@testing-library/react';
import {
  ArchiveNewsletterCampaignDocument,
  NewsletterCampaignsDocument,
  NewsletterCampaignStatsSummariesDocument,
  UnarchiveNewsletterCampaignDocument,
} from '@wepublish/editor/api';
import { AuthContext, sessionWithPermissions } from '@wepublish/ui/editor';
import { MemoryRouter } from 'react-router-dom';
import { NewsletterCampaignList } from './newsletter-campaign-list';

const features = new Set<string>();

vi.mock('@wepublish/ui/editor', async importOriginal => ({
  ...(await importOriginal<object>()),
  useFeature: (feature: string) => features.has(feature),
}));

const counts = (changes: object = {}) => ({
  __typename: 'NewsletterDeliveryCounts',
  pending: 0,
  sending: 0,
  sent: 0,
  failed: 0,
  skipped: 0,
  unknown: 0,
  total: 0,
  ...changes,
});

const campaign = (
  id: string,
  title: string,
  status: string,
  changes: object = {}
) => ({
  __typename: 'NewsletterCampaign',
  id,
  title,
  status,
  createdAt: '2026-10-01T00:00:00.000Z',
  modifiedAt: '2026-10-02T00:00:00.000Z',
  blockCount: 2,
  mailchimpCampaignWebId: null,
  mailchimpEditUrl: null,
  channel: 'mailchimp',
  listId: null,
  sendStatus: null,
  sendAlert: null,
  sendError: null,
  scheduledAt: null,
  startedAt: null,
  finishedAt: null,
  subject: null,
  trackOpens: null,
  trackClicks: null,
  utmCampaign: null,
  totalCount: 0,
  deliveryCounts: counts(),
  statsSummary: null as object | null,
  ...changes,
});

const summary = (changes: object = {}) => ({
  __typename: 'NewsletterStatsSummary',
  recipients: 0,
  delivered: 0,
  openRate: null,
  clickThroughRate: null,
  ...changes,
});

const active = campaign('campaign-1', 'Ausgabe 1', 'active');
const archived = campaign('campaign-2', 'Ausgabe 0', 'archived');

type Fixture = ReturnType<typeof campaign>;

const list = (includeArchived: boolean, campaigns: Fixture[]) => ({
  request: {
    query: NewsletterCampaignsDocument,
    variables: { includeArchived },
  },
  result: {
    data: {
      newsletterCampaigns: campaigns.map(({ statsSummary, ...rest }) => rest),
    },
  },
});

/** The rates come in their own query, which the list does not poll. */
const summaries = (includeArchived: boolean, campaigns: Fixture[]) => ({
  request: {
    query: NewsletterCampaignStatsSummariesDocument,
    variables: { includeArchived },
  },
  result: {
    data: {
      newsletterCampaigns: campaigns.map(({ id, statsSummary }) => ({
        __typename: 'NewsletterCampaign',
        id,
        statsSummary,
      })),
    },
  },
});

const smtpList = (campaigns: Fixture[]) => [
  list(false, campaigns),
  summaries(false, campaigns),
];

const renderWith = (mocks: MockedResponse[]) =>
  render(
    <ThemeProvider theme={createTheme({ cssVariables: true })}>
      <MockedProvider mocks={mocks}>
        <MemoryRouter>
          <NewsletterCampaignList />
        </MemoryRouter>
      </MockedProvider>
    </ThemeProvider>
  );

const headers = () =>
  screen.getAllByRole('columnheader').map(header => header.textContent);

describe('NewsletterCampaignList', () => {
  it('archives an issue, which then leaves the list', async () => {
    const archive = vi.fn(() => ({
      data: {
        archiveNewsletterCampaign: { ...active, status: 'archived' },
      },
    }));

    renderWith([
      list(false, [active]),
      {
        request: {
          query: ArchiveNewsletterCampaignDocument,
          variables: { id: 'campaign-1' },
        },
        result: archive,
      },
      list(false, []),
    ]);

    fireEvent.click(
      await screen.findByRole('button', { name: 'newsletter.list.archive' })
    );

    await vi.waitFor(() => expect(archive).toHaveBeenCalled());
    await vi.waitFor(() => expect(screen.queryByText('Ausgabe 1')).toBeNull());
  });

  it('shows archived issues on request and restores them', async () => {
    const unarchive = vi.fn(() => ({
      data: { unarchiveNewsletterCampaign: { ...archived, status: 'active' } },
    }));

    renderWith([
      list(false, [active]),
      list(true, [active, archived]),
      {
        request: {
          query: UnarchiveNewsletterCampaignDocument,
          variables: { id: 'campaign-2' },
        },
        result: unarchive,
      },
      list(true, [active, { ...archived, status: 'active' }]),
    ]);

    await screen.findByText('Ausgabe 1');
    expect(screen.queryByText('Ausgabe 0')).toBeNull();

    fireEvent.click(screen.getByLabelText('newsletter.list.showArchived'));

    await screen.findByText('Ausgabe 0');
    expect(screen.getByText('newsletter.list.archived')).toBeTruthy();
    // An archived issue offers restoring, not archiving it a second time.
    expect(
      screen.getAllByRole('button', { name: 'newsletter.list.archive' })
    ).toHaveLength(1);

    fireEvent.click(
      screen.getByRole('button', { name: 'newsletter.list.unarchive' })
    );

    await vi.waitFor(() => expect(unarchive).toHaveBeenCalled());
    await vi.waitFor(() =>
      expect(screen.queryByText('newsletter.list.archived')).toBeNull()
    );
  });

  it('names the title field of a new issue', () => {
    render(
      <ThemeProvider theme={createTheme({ cssVariables: true })}>
        <AuthContext.Provider value={sessionWithPermissions}>
          <MockedProvider mocks={[list(false, [])]}>
            <MemoryRouter>
              <NewsletterCampaignList />
            </MemoryRouter>
          </MockedProvider>
        </AuthContext.Provider>
      </ThemeProvider>
    );

    expect(
      screen.getByRole('textbox', { name: 'newsletter.list.titlePlaceholder' })
    ).toBeTruthy();
  });

  describe('with the SMTP channel', () => {
    beforeEach(() => features.add('newsletter-smtp'));
    afterEach(() => features.clear());

    it('shows channel, send and recipients of each issue', async () => {
      renderWith(
        smtpList([
          campaign('campaign-3', 'Ausgabe 3', 'active', {
            channel: 'smtp',
            listId: 'list-1',
            sendStatus: 'sending',
            startedAt: '2026-12-14T17:00:00.000Z',
            totalCount: 42,
            deliveryCounts: counts({
              pending: 10,
              sent: 30,
              skipped: 2,
              total: 42,
            }),
            statsSummary: summary({ recipients: 40, delivered: 30 }),
          }),
          active,
        ])
      );

      await screen.findByText('Ausgabe 3');

      expect(screen.getByText('newsletter.list.channel')).toBeTruthy();
      expect(screen.getByText('SMTP')).toBeTruthy();
      expect(screen.getByText('Mailchimp')).toBeTruthy();
      expect(screen.getByText('newsletter.sendStatus.sending')).toBeTruthy();
      expect(screen.getByText('30 / 40')).toBeTruthy();
      // The skipped ones are not recipients.
      expect(await screen.findByText('40')).toBeTruthy();
    });

    it('shows open and click-through rate of an SMTP send, nothing for Mailchimp', async () => {
      renderWith(
        smtpList([
          campaign('campaign-3', 'Ausgabe 3', 'active', {
            channel: 'smtp',
            sendStatus: 'sent',
            startedAt: '2026-12-14T17:00:00.000Z',
            finishedAt: '2026-12-14T18:00:00.000Z',
            totalCount: 100,
            deliveryCounts: counts({ sent: 100, total: 100 }),
            statsSummary: summary({
              recipients: 100,
              delivered: 98,
              openRate: 0.4134,
              clickThroughRate: 0.052,
            }),
          }),
          active,
        ])
      );

      await screen.findByText('Ausgabe 3');

      expect(screen.getByText('newsletter.list.openRate')).toBeTruthy();
      expect(screen.getByText('newsletter.list.clickThroughRate')).toBeTruthy();
      expect(await screen.findByText('41.3%')).toBeTruthy();
      expect(screen.getByText('5.2%')).toBeTruthy();

      const mailchimpRow = screen.getByText('Ausgabe 1').closest('tr');
      // Send, recipients and both rates: all empty.
      expect(
        within(mailchimpRow as HTMLElement)
          .getAllByRole('cell')
          .filter(cell => cell.textContent === '—')
      ).toHaveLength(4);
    });

    it('starts without blocks, last change and Mailchimp draft, so the rates fit beside the actions', async () => {
      renderWith(smtpList([active]));

      await screen.findByText('Ausgabe 1');

      expect(headers()).toEqual([
        'newsletter.list.name',
        'newsletter.list.channel',
        'newsletter.list.send',
        'newsletter.list.recipients',
        'newsletter.list.openRate',
        'newsletter.list.clickThroughRate',
        'newsletter.list.actions',
      ]);
    });

    it('leads from a started send to its report', async () => {
      renderWith(
        smtpList([
          campaign('campaign-3', 'Ausgabe 3', 'active', {
            channel: 'smtp',
            sendStatus: 'sent',
            startedAt: '2026-12-14T17:00:00.000Z',
            statsSummary: summary({ recipients: 3, delivered: 3 }),
          }),
          campaign('campaign-4', 'Ausgabe 4', 'active', {
            channel: 'smtp',
            sendStatus: 'scheduled',
            scheduledAt: '2026-12-16T17:00:00.000Z',
            statsSummary: summary(),
          }),
        ])
      );

      await screen.findByText('Ausgabe 3');

      const reports = screen.getAllByRole('link', {
        name: 'newsletter.stats.open',
      });
      expect(reports).toHaveLength(1);
      expect(reports[0].getAttribute('href')).toBe(
        '/newsletter/report/campaign-3'
      );
    });

    it('raises an alert above the status', async () => {
      renderWith(
        smtpList([
          campaign('campaign-3', 'Ausgabe 3', 'active', {
            channel: 'smtp',
            sendStatus: 'scheduled',
            sendAlert: 'overdue',
            scheduledAt: '2026-12-14T17:00:00.000Z',
          }),
        ])
      );

      expect(
        await screen.findByText('newsletter.sendAlert.overdue')
      ).toBeTruthy();
    });
  });

  it('shows no send columns while the feature is off', async () => {
    renderWith([list(false, [active])]);

    await screen.findByText('Ausgabe 1');

    expect(screen.queryByText('newsletter.list.channel')).toBeNull();
    expect(screen.queryByText('newsletter.list.send')).toBeNull();
    expect(screen.queryByText('newsletter.list.openRate')).toBeNull();
    expect(headers()).toEqual([
      'newsletter.list.name',
      'newsletter.list.blocks',
      'newsletter.list.modified',
      'newsletter.list.mailchimp',
      'newsletter.list.actions',
    ]);
  });
});
