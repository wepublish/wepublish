import type { MockedResponse } from '@apollo/client/testing';
import { MockedProvider } from '@apollo/client/testing/react';
import { createTheme, ThemeProvider } from '@mui/material';
import { fireEvent, render, screen, within } from '@testing-library/react';
import type { NewsletterCampaignSendStateFragment } from '@wepublish/editor/api';
import {
  CancelNewsletterCampaignDocument,
  NewsletterSendAlert,
  NewsletterSendEstimateDocument,
  NewsletterSendStatus,
  PauseNewsletterCampaignDocument,
  ResumeNewsletterCampaignDocument,
} from '@wepublish/editor/api';
import type { AuthContextState } from '@wepublish/ui/editor';
import { AuthContext } from '@wepublish/ui/editor';
import { MemoryRouter } from 'react-router-dom';
import { SendProgress } from './send-progress';

const state = (
  changes: Partial<NewsletterCampaignSendStateFragment> = {}
): NewsletterCampaignSendStateFragment =>
  ({
    __typename: 'NewsletterCampaign',
    id: 'campaign-1',
    channel: 'smtp',
    listId: 'list-1',
    sendStatus: NewsletterSendStatus.Sending,
    sendAlert: null,
    sendError: null,
    scheduledAt: '2026-12-14T17:00:00.000Z',
    startedAt: '2026-12-14T17:00:10.000Z',
    finishedAt: null,
    subject: 'Was heute wichtig war',
    trackOpens: true,
    trackClicks: true,
    utmCampaign: 'ausgabe-14-dezember',
    totalCount: 8450,
    deliveryCounts: {
      __typename: 'NewsletterDeliveryCounts',
      pending: 5300,
      sending: 8,
      sent: 3098,
      failed: 4,
      skipped: 38,
      unknown: 2,
      total: 8450,
    },
    ...changes,
  }) as NewsletterCampaignSendStateFragment;

const estimate: MockedResponse = {
  request: {
    query: NewsletterSendEstimateDocument,
    variables: { id: 'campaign-1' },
  },
  result: {
    data: {
      newsletterSendEstimate: {
        __typename: 'NewsletterSendEstimate',
        recipients: 8412,
        skipped: 38,
        queuedAhead: 0,
        ratePerHour: 1000,
      },
    },
  },
  maxUsageCount: 10,
};

const control = (query: MockedResponse['request']['query'], data: object) => {
  const answer = vi.fn(() => ({ data }));

  return {
    answer,
    mock: {
      request: { query, variables: { id: 'campaign-1' } },
      result: answer,
    } as MockedResponse,
  };
};

const sessionWith = (permissions: string[]): AuthContextState =>
  ({
    session: {
      sessionRoles: [
        { id: 'role', permissions: permissions.map(id => ({ id })) },
      ],
    },
  }) as unknown as AuthContextState;

const renderProgress = (
  sendState: NewsletterCampaignSendStateFragment,
  mocks: MockedResponse[] = [],
  auth: AuthContextState = {}
) =>
  render(
    <ThemeProvider theme={createTheme()}>
      <AuthContext.Provider value={auth}>
        <MockedProvider mocks={[estimate, ...mocks]}>
          <MemoryRouter>
            <SendProgress
              campaignId="campaign-1"
              listName="Abendausgabe"
              state={sendState}
            />
          </MemoryRouter>
        </MockedProvider>
      </AuthContext.Provider>
    </ThemeProvider>
  );

const tile = (label: string) =>
  within(screen.getByText(label).closest('li') as HTMLElement);

describe('SendProgress', () => {
  it('counts what is done, what waits and what is unclear', () => {
    renderProgress(state());

    expect(screen.getByText('newsletter.sendStatus.sending')).toBeTruthy();
    expect(tile('newsletter.progress.pending').getByText('5’308')).toBeTruthy();
    expect(tile('newsletter.progress.sent').getByText('3’098')).toBeTruthy();
    expect(tile('newsletter.progress.failed').getByText('4')).toBeTruthy();
    expect(tile('newsletter.progress.unknown').getByText('2')).toBeTruthy();
    expect(tile('newsletter.progress.skipped').getByText('38')).toBeTruthy();
    expect(screen.getByText('3’104 / 8’412')).toBeTruthy();
  });

  it('explains the unclear deliveries only when there are some', () => {
    const { unmount } = renderProgress(state());

    expect(screen.getByText('newsletter.progress.unknownHint')).toBeTruthy();

    unmount();
    renderProgress(
      state({
        deliveryCounts: { ...state().deliveryCounts, unknown: 0 },
      })
    );

    expect(screen.queryByText('newsletter.progress.unknownHint')).toBeNull();
  });

  it('says when a running send will be done, once the rate is known', async () => {
    renderProgress(state());

    expect(
      await screen.findByText('newsletter.progress.expectedEnd')
    ).toBeTruthy();
  });

  it('pauses a running send', async () => {
    const { answer, mock } = control(PauseNewsletterCampaignDocument, {
      pauseNewsletterCampaign: state({
        sendStatus: NewsletterSendStatus.Paused,
      }),
    });

    renderProgress(state(), [mock]);

    expect(
      screen.queryByRole('button', { name: 'newsletter.progress.resume' })
    ).toBeNull();
    fireEvent.click(
      screen.getByRole('button', { name: 'newsletter.progress.pause' })
    );

    await vi.waitFor(() => expect(answer).toHaveBeenCalled());
  });

  it('explains a stalled send and resumes it', async () => {
    const { answer, mock } = control(ResumeNewsletterCampaignDocument, {
      resumeNewsletterCampaign: state(),
    });

    renderProgress(state({ sendAlert: NewsletterSendAlert.Stalled }), [mock]);

    expect(screen.getByText('newsletter.progress.stalledTitle')).toBeTruthy();
    expect(screen.getByText('newsletter.progress.stalledText')).toBeTruthy();

    fireEvent.click(
      screen.getByRole('button', { name: 'newsletter.progress.resume' })
    );

    await vi.waitFor(() => expect(answer).toHaveBeenCalled());
  });

  it('explains an overdue send', () => {
    renderProgress(
      state({
        sendStatus: NewsletterSendStatus.Scheduled,
        sendAlert: NewsletterSendAlert.Overdue,
        startedAt: null,
      })
    );

    expect(screen.getByText('newsletter.progress.overdueTitle')).toBeTruthy();
    expect(
      screen.getByRole('button', { name: 'newsletter.progress.resume' })
    ).toBeTruthy();
  });

  it('shows why the send paused itself, with the way to the integration', () => {
    renderProgress(
      state({
        sendStatus: NewsletterSendStatus.Paused,
        sendError: '535 Authentication failed',
      })
    );

    expect(screen.getByText('535 Authentication failed')).toBeTruthy();
    expect(
      screen
        .getByRole('link', { name: 'newsletter.progress.toIntegration' })
        .getAttribute('href')
    ).toBe('/integrations/newsletter-sender');
  });

  it('cancels only after a confirmation', async () => {
    const { answer, mock } = control(CancelNewsletterCampaignDocument, {
      cancelNewsletterCampaign: state({
        sendStatus: NewsletterSendStatus.Canceled,
      }),
    });

    renderProgress(state(), [mock]);

    fireEvent.click(
      screen.getByRole('button', { name: 'newsletter.progress.cancel' })
    );
    expect(screen.getByText('newsletter.progress.cancelTitle')).toBeTruthy();

    fireEvent.click(
      screen.getByRole('button', { name: 'newsletter.progress.keepSending' })
    );
    expect(answer).not.toHaveBeenCalled();

    // The page is hidden from the accessibility tree until the dialog is gone.
    fireEvent.click(
      await screen.findByRole('button', { name: 'newsletter.progress.cancel' })
    );
    fireEvent.click(
      screen.getByRole('button', { name: 'newsletter.progress.confirmCancel' })
    );

    await vi.waitFor(() => expect(answer).toHaveBeenCalled());
  });

  it('offers no controls without the permission to send', () => {
    renderProgress(state(), [], sessionWith(['CAN_GET_NEWSLETTER_CAMPAIGNS']));

    expect(
      screen.queryByRole('button', { name: 'newsletter.progress.pause' })
    ).toBeNull();
    expect(
      screen.queryByRole('button', { name: 'newsletter.progress.cancel' })
    ).toBeNull();
  });

  it('offers nothing for a send that is over', () => {
    renderProgress(
      state({
        sendStatus: NewsletterSendStatus.Sent,
        finishedAt: '2026-12-15T01:30:00.000Z',
      })
    );

    expect(screen.getByText('newsletter.sendStatus.sent')).toBeTruthy();
    expect(screen.queryAllByRole('button')).toHaveLength(0);
  });

  it('leads to the report once the send has started', () => {
    const { unmount } = renderProgress(state());

    expect(
      screen
        .getByRole('link', { name: 'newsletter.stats.open' })
        .getAttribute('href')
    ).toBe('/newsletter/report/campaign-1');
    unmount();

    renderProgress(
      state({ sendStatus: NewsletterSendStatus.Scheduled, startedAt: null })
    );

    expect(
      screen.queryByRole('link', { name: 'newsletter.stats.open' })
    ).toBeNull();
  });

  it('says that nothing went out yet', () => {
    renderProgress(
      state({ sendStatus: null, startedAt: null, scheduledAt: null })
    );

    expect(screen.getByText('newsletter.progress.notSent')).toBeTruthy();
  });
});
