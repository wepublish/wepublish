import type { MockedResponse } from '@apollo/client/testing';
import { MockedProvider } from '@apollo/client/testing/react';
import { createTheme, ThemeProvider } from '@mui/material';
import { fireEvent, render, screen } from '@testing-library/react';
import {
  NewsletterSendEstimateDocument,
  ScheduleNewsletterCampaignDocument,
  SettingName,
  SettingsListDocument,
} from '@wepublish/editor/api';
import type { ReportState } from './report';
import { EMPTY_REPORT, ReportContext } from './report';
import { SendDialog } from './send-dialog';

const estimate: MockedResponse = {
  request: {
    query: NewsletterSendEstimateDocument,
    variables: { id: 'campaign-1' },
  },
  result: {
    data: {
      newsletterSendEstimate: {
        __typename: 'NewsletterSendEstimate',
        recipients: 8000,
        skipped: 38,
        queuedAhead: 412,
        ratePerHour: 1000,
      },
    },
  },
};

const setting = (name: SettingName, value: boolean) => ({
  __typename: 'Setting',
  id: name,
  name,
  value,
  settingRestriction: null,
});

const settings: MockedResponse = {
  request: { query: SettingsListDocument },
  result: {
    data: {
      settings: [
        setting(SettingName.NewsletterTrackOpens, false),
        setting(SettingName.NewsletterTrackClicks, true),
      ],
    },
  },
};

const sendState = {
  __typename: 'NewsletterCampaign',
  id: 'campaign-1',
  channel: 'smtp',
  listId: 'list-1',
  sendStatus: 'scheduled',
  sendAlert: null,
  sendError: null,
  scheduledAt: '2026-12-14T17:00:00.000Z',
  startedAt: null,
  finishedAt: null,
  subject: 'Ausgabe 14. Dezember',
  trackOpens: false,
  trackClicks: true,
  utmCampaign: 'ausgabe-14-dezember',
  totalCount: 0,
  deliveryCounts: {
    __typename: 'NewsletterDeliveryCounts',
    pending: 0,
    sending: 0,
    sent: 0,
    failed: 0,
    skipped: 0,
    unknown: 0,
    total: 0,
  },
};

const schedule = (
  input: object,
  result: object = { data: { scheduleNewsletterCampaign: sendState } }
) => {
  const answer = vi.fn(() => result);

  return {
    answer,
    mock: {
      request: {
        query: ScheduleNewsletterCampaignDocument,
        variables: { id: 'campaign-1', input },
      },
      result: answer,
    } as MockedResponse,
  };
};

const renderDialog = (
  mocks: MockedResponse[],
  {
    report = {
      ...EMPTY_REPORT,
      report: {
        bytes: 2048,
        missingFooter: [],
        missingArticles: [],
        smtpProblems: [],
      },
    },
    onScheduled = vi.fn(),
  }: { report?: ReportState; onScheduled?: () => void } = {}
) =>
  render(
    <ThemeProvider theme={createTheme()}>
      <MockedProvider mocks={mocks}>
        <ReportContext.Provider value={report}>
          <SendDialog
            open
            onClose={vi.fn()}
            campaignId="campaign-1"
            title="Ausgabe 14. Dezember"
            listName="Abendausgabe"
            preheader="Gemeinderat"
            onScheduled={onScheduled}
          />
        </ReportContext.Provider>
      </MockedProvider>
    </ThemeProvider>
  );

// A required field's label carries MUI's asterisk.
const valueOf = (label: string) =>
  (screen.getByLabelText(new RegExp(`^${label}`)) as HTMLInputElement).value;

describe('SendDialog', () => {
  it('prefills the send and plans it for now after a confirmation', async () => {
    const onScheduled = vi.fn();
    const { answer, mock } = schedule({
      subject: 'Ausgabe 14. Dezember',
      preheader: 'Gemeinderat',
      scheduledAt: null,
      trackOpens: false,
      trackClicks: true,
      utmCampaign: 'ausgabe-14-dezember',
    });

    renderDialog([estimate, settings, mock], { onScheduled });

    expect(await screen.findByText('8’000')).toBeTruthy();
    expect(valueOf('newsletter.send.subject')).toBe('Ausgabe 14. Dezember');
    expect(valueOf('newsletter.send.preheader')).toBe('Gemeinderat');
    expect(valueOf('newsletter.send.utmCampaign')).toBe('ausgabe-14-dezember');
    expect(screen.getByText('newsletter.send.expectedEnd')).toBeTruthy();

    await vi.waitFor(() =>
      expect(
        (
          screen.getByLabelText(
            'newsletter.send.trackOpens'
          ) as HTMLInputElement
        ).checked
      ).toBe(false)
    );
    expect(
      (screen.getByLabelText('newsletter.send.trackClicks') as HTMLInputElement)
        .checked
    ).toBe(true);

    fireEvent.click(
      screen.getByRole('button', { name: 'newsletter.send.next' })
    );

    expect(screen.getByText('newsletter.send.confirmIntro')).toBeTruthy();
    expect(answer).not.toHaveBeenCalled();

    fireEvent.click(
      screen.getByRole('button', { name: 'newsletter.send.confirmNow' })
    );

    await vi.waitFor(() =>
      expect(onScheduled).toHaveBeenCalledWith('Gemeinderat')
    );
    expect(answer).toHaveBeenCalled();
  });

  it('plans a later start, without UTM parameters', async () => {
    const onScheduled = vi.fn();
    const { mock } = schedule({
      subject: 'Ausgabe 14. Dezember',
      preheader: 'Neu',
      scheduledAt: new Date('2030-01-20T18:00').toISOString(),
      trackOpens: false,
      trackClicks: true,
      utmCampaign: null,
    });

    renderDialog([estimate, settings, mock], { onScheduled });

    await screen.findByText('8’000');
    await vi.waitFor(() =>
      expect(
        (
          screen.getByLabelText(
            'newsletter.send.trackOpens'
          ) as HTMLInputElement
        ).checked
      ).toBe(false)
    );

    fireEvent.change(screen.getByLabelText('newsletter.send.preheader'), {
      target: { value: 'Neu' },
    });
    fireEvent.click(screen.getByLabelText('newsletter.send.utm'));
    expect(screen.queryByLabelText('newsletter.send.utmCampaign')).toBeNull();

    fireEvent.click(screen.getByLabelText('newsletter.send.later'));
    fireEvent.change(screen.getByLabelText('newsletter.send.date'), {
      target: { value: '2030-01-20' },
    });
    fireEvent.change(screen.getByLabelText('newsletter.send.time'), {
      target: { value: '18:00' },
    });

    fireEvent.click(
      screen.getByRole('button', { name: 'newsletter.send.next' })
    );
    fireEvent.click(
      screen.getByRole('button', { name: 'newsletter.send.confirmLater' })
    );

    await vi.waitFor(() => expect(onScheduled).toHaveBeenCalledWith('Neu'));
  });

  it('holds the send back while the check finds a problem', async () => {
    renderDialog([estimate, settings], {
      report: {
        ...EMPTY_REPORT,
        smtp: true,
        report: {
          bytes: 2048,
          missingFooter: [],
          missingArticles: [],
          smtpProblems: ['Unbekannter Merge-Tag «*|FOO|*»'],
        },
      },
    });

    expect(
      await screen.findByText('Unbekannter Merge-Tag «*|FOO|*»')
    ).toBeTruthy();
    expect(
      (
        screen.getByRole('button', {
          name: 'newsletter.send.next',
        }) as HTMLButtonElement
      ).disabled
    ).toBe(true);
  });

  it('says why the API refused the send', async () => {
    const { mock } = schedule(
      {
        subject: 'Ausgabe 14. Dezember',
        preheader: 'Gemeinderat',
        scheduledAt: null,
        trackOpens: false,
        trackClicks: true,
        utmCampaign: 'ausgabe-14-dezember',
      },
      { errors: [{ message: 'Die Liste wird über Mailchimp versandt' }] }
    );

    renderDialog([estimate, settings, mock]);

    await screen.findByText('8’000');
    await vi.waitFor(() =>
      expect(
        (
          screen.getByLabelText(
            'newsletter.send.trackOpens'
          ) as HTMLInputElement
        ).checked
      ).toBe(false)
    );

    fireEvent.click(
      screen.getByRole('button', { name: 'newsletter.send.next' })
    );
    fireEvent.click(
      screen.getByRole('button', { name: 'newsletter.send.confirmNow' })
    );

    expect(
      await screen.findByText('Die Liste wird über Mailchimp versandt')
    ).toBeTruthy();
  });
});
