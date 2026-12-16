import type { MockedResponse } from '@apollo/client/testing';
import { MockedProvider } from '@apollo/client/testing/react';
import { createTheme, ThemeProvider } from '@mui/material';
import { render, screen, within } from '@testing-library/react';
import {
  NewsletterCampaignStatsDocument,
  NewsletterSkipReason,
  NewsletterStatsCampaignDocument,
} from '@wepublish/editor/api';
import { GraphQLError } from 'graphql';
import i18next from 'i18next';
import { I18nextProvider } from 'react-i18next';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { NewsletterCampaignStatsPage } from './campaign-stats-page';

const campaign = (changes: object = {}) => ({
  __typename: 'NewsletterCampaign',
  id: 'campaign-1',
  title: 'Abendausgabe 14. Dezember',
  channel: 'smtp',
  listId: 'list-1',
  sendStatus: 'sent',
  sendAlert: null,
  sendError: null,
  scheduledAt: '2026-12-14T17:00:00.000Z',
  startedAt: '2026-12-14T17:00:10.000Z',
  finishedAt: '2026-12-14T19:30:00.000Z',
  subject: 'Was heute wichtig war',
  trackOpens: true,
  trackClicks: true,
  utmCampaign: null,
  totalCount: 8450,
  deliveryCounts: {
    __typename: 'NewsletterDeliveryCounts',
    pending: 0,
    sending: 0,
    sent: 8400,
    failed: 6,
    skipped: 38,
    unknown: 6,
    total: 8450,
  },
  ...changes,
});

const stats = (changes: object = {}) => ({
  __typename: 'NewsletterCampaignStats',
  rolledUp: false,
  recipients: 8412,
  skipped: 38,
  skippedByReason: [
    {
      __typename: 'NewsletterSkipCount',
      reason: NewsletterSkipReason.DeadAddress,
      count: 30,
    },
    {
      __typename: 'NewsletterSkipCount',
      reason: NewsletterSkipReason.UnsubscribedMeanwhile,
      count: 8,
    },
  ],
  inFlight: 0,
  sent: 8400,
  failed: 6,
  unknown: 6,
  hardBounced: 21,
  hardBounceRate: 0.0025,
  blocked: 4,
  softBounced: 12,
  delivered: 8375,
  confirmedByRelay: 8290,
  uniqueHumanOpens: 3462,
  machineOpens: 1210,
  uniqueClicks: 436,
  unsubscribed: 9,
  complained: 2,
  openRate: 0.4134,
  clickThroughRate: 0.052,
  clickToOpenRate: 0.126,
  unsubscribeRate: 0.0011,
  complaintRate: 0.0002,
  perLink: [
    {
      __typename: 'NewsletterLinkStats',
      position: 1,
      url: 'https://example.ch/a/wahlen',
      label: 'Die Wahlen im Überblick \u200b',
      clicks: 300,
      uniqueClicks: 280,
    },
    {
      __typename: 'NewsletterLinkStats',
      position: 2,
      url: 'https://example.ch/a/wetter',
      label: null,
      clicks: 100,
      uniqueClicks: 90,
    },
  ],
  hourly: [
    { __typename: 'NewsletterHourStats', hour: 0, opens: 1800, clicks: 200 },
    { __typename: 'NewsletterHourStats', hour: 5, opens: 40, clicks: 3 },
  ],
  perDomain: [
    {
      __typename: 'NewsletterDomainStats',
      domain: 'gmail.com',
      recipients: 3000,
      delivered: 2980,
      hardBounced: 15,
      blocked: 1,
      softBounced: 4,
      uniqueHumanOpens: 1192,
      uniqueClicks: 149,
    },
  ],
  ...changes,
});

const campaignMock = (changes: object = {}): MockedResponse => ({
  request: {
    query: NewsletterStatsCampaignDocument,
    variables: { id: 'campaign-1' },
  },
  result: { data: { newsletterCampaign: campaign(changes) } },
});

const statsMock = (changes: object = {}): MockedResponse => ({
  request: {
    query: NewsletterCampaignStatsDocument,
    variables: { id: 'campaign-1' },
  },
  result: { data: { newsletterCampaignStats: stats(changes) } },
});

const english = i18next.createInstance();

void english.init({
  lng: 'en',
  initImmediate: false,
  resources: {
    en: {
      translation: {
        newsletter: {
          stats: {
            kpi: {
              likelyHumanPeople_one: '{{number}} person, likely human',
              likelyHumanPeople_other: '{{number}} people, likely human',
              people_one: '{{number}} person',
              people_other: '{{number}} people',
            },
            links: {
              totalClicks_one: '{{number}} click',
              totalClicks_other: '{{number}} clicks',
              fromPeople_one: 'from {{number}} person',
              fromPeople_other: 'from {{number}} people',
            },
          },
        },
      },
    },
  },
});

const renderPage = (mocks: MockedResponse[]) =>
  render(
    <ThemeProvider theme={createTheme({ cssVariables: true })}>
      <MockedProvider mocks={mocks}>
        <MemoryRouter initialEntries={['/newsletter/report/campaign-1']}>
          <Routes>
            <Route
              path="/newsletter/report/:id"
              element={<NewsletterCampaignStatsPage />}
            />
          </Routes>
        </MemoryRouter>
      </MockedProvider>
    </ThemeProvider>
  );

const tile = (label: string) =>
  within(screen.getByText(label).closest('li') as HTMLElement);

const row = (label: string) =>
  within(screen.getByText(label).closest('tr') as HTMLElement);

describe('NewsletterCampaignStatsPage', () => {
  it('counts people and clicks in the singular and the plural', async () => {
    const statsOfOne = statsMock({
      uniqueHumanOpens: 1,
      uniqueClicks: 1,
      unsubscribed: 2,
      perLink: [
        {
          __typename: 'NewsletterLinkStats',
          position: 1,
          url: 'https://example.ch/a/wahlen',
          label: 'Die Wahlen',
          clicks: 3,
          uniqueClicks: 1,
        },
      ],
    });

    render(
      <I18nextProvider i18n={english}>
        <ThemeProvider theme={createTheme({ cssVariables: true })}>
          <MockedProvider mocks={[campaignMock(), statsOfOne]}>
            <MemoryRouter initialEntries={['/newsletter/report/campaign-1']}>
              <Routes>
                <Route
                  path="/newsletter/report/:id"
                  element={<NewsletterCampaignStatsPage />}
                />
              </Routes>
            </MemoryRouter>
          </MockedProvider>
        </ThemeProvider>
      </I18nextProvider>
    );

    // Opens and clicks each come from one person.
    expect(await screen.findAllByText('1 person, likely human')).toHaveLength(
      2
    );
    expect(screen.getByText('2 people')).toBeTruthy();
    expect(screen.getByText('3 clicks from 1 person')).toBeTruthy();
  });

  it('names the issue and leads back to it', async () => {
    renderPage([campaignMock(), statsMock()]);

    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: /Abendausgabe 14. Dezember/,
      })
    ).toBeTruthy();
    expect(screen.getByText('newsletter.sendStatus.sent')).toBeTruthy();
    expect(
      screen
        .getByRole('link', { name: 'newsletter.stats.toEditor' })
        .getAttribute('href')
    ).toBe('/newsletter/edit/campaign-1');
  });

  it('shows the key figures over the delivered mails, as likely human', async () => {
    renderPage([campaignMock(), statsMock()]);

    await screen.findByText('newsletter.stats.kpi.delivered');

    expect(
      tile('newsletter.stats.kpi.delivered').getByText('8’375')
    ).toBeTruthy();
    expect(
      tile('newsletter.stats.kpi.openRate').getByText('41.3%')
    ).toBeTruthy();
    expect(
      tile('newsletter.stats.kpi.openRate').getByText(
        'newsletter.stats.kpi.likelyHumanPeople'
      )
    ).toBeTruthy();
    expect(
      tile('newsletter.stats.kpi.clickThroughRate').getByText('5.2%')
    ).toBeTruthy();
    expect(
      tile('newsletter.stats.kpi.clickToOpenRate').getByText('12.6%')
    ).toBeTruthy();
    expect(
      tile('newsletter.stats.kpi.unsubscribeRate').getByText('0.11%')
    ).toBeTruthy();
    expect(
      tile('newsletter.stats.kpi.complaintRate').getByText('0.02%')
    ).toBeTruthy();
    expect(
      tile('newsletter.stats.kpi.hardBounceRate').getByText('0.25%')
    ).toBeTruthy();
    expect(screen.getByText('newsletter.stats.humanNote')).toBeTruthy();
  });

  it('explains every delivery outcome, the unclear ones included', async () => {
    renderPage([campaignMock(), statsMock()]);

    await screen.findByText('newsletter.stats.outcome.heading');

    expect(row('newsletter.stats.outcome.unknown').getByText('6')).toBeTruthy();
    expect(
      row('newsletter.stats.outcome.unknown').getByText(
        'newsletter.stats.outcome.unknownMeaning'
      )
    ).toBeTruthy();
    expect(
      row('newsletter.stats.outcome.confirmedByRelay').getByText('8’290')
    ).toBeTruthy();
    expect(
      row('newsletter.stats.outcome.machineOpens').getByText('1’210')
    ).toBeTruthy();
    // Nothing is waiting any more, so that row stays out.
    expect(screen.queryByText('newsletter.stats.outcome.inFlight')).toBeNull();
  });

  it('gives the hard-bounce rate only once the send has finished', async () => {
    renderPage([
      campaignMock({ sendStatus: 'sending', finishedAt: null }),
      statsMock({ inFlight: 400 }),
    ]);

    await screen.findByText('newsletter.stats.kpi.hardBounceRate');

    expect(
      tile('newsletter.stats.kpi.hardBounceRate').queryByText('0.25%')
    ).toBeNull();
    expect(
      tile('newsletter.stats.kpi.hardBounceRate').getByText(
        'newsletter.stats.kpi.hardBounceLater'
      )
    ).toBeTruthy();
    expect(
      row('newsletter.stats.outcome.inFlight').getByText('400')
    ).toBeTruthy();
    expect(screen.getByText('newsletter.stats.runningNote')).toBeTruthy();
  });

  it('warns about complaints above 0.1 %', async () => {
    renderPage([campaignMock(), statsMock({ complaintRate: 0.0024 })]);

    expect(
      await screen.findByText('newsletter.stats.complaintWarning')
    ).toBeTruthy();
  });

  it('says when the relay has not confirmed the deliveries', async () => {
    renderPage([campaignMock(), statsMock({ confirmedByRelay: 0 })]);

    expect(
      await screen.findByText('newsletter.stats.relayGapWarning')
    ).toBeTruthy();
  });

  it('names the reason of every skipped reader', async () => {
    renderPage([campaignMock(), statsMock()]);

    await screen.findByText('newsletter.stats.skipped.heading');

    expect(
      row('newsletter.stats.skipReason.deadAddress').getByText('30')
    ).toBeTruthy();
    expect(
      row('newsletter.stats.skipReason.unsubscribedMeanwhile').getByText('8')
    ).toBeTruthy();
    expect(row('newsletter.stats.skipped.total').getByText('38')).toBeTruthy();
  });

  it('counts the clicks per link, with their share', async () => {
    renderPage([campaignMock(), statsMock()]);

    await screen.findByText('newsletter.stats.links.heading');

    const first = row('Die Wahlen im Überblick');
    expect(first.getByText('280')).toBeTruthy();
    expect(first.getByText('300')).toBeTruthy();
    expect(first.getByText('75%')).toBeTruthy();
    // A link without text is shown by its address.
    expect(row('https://example.ch/a/wetter').getByText('25%')).toBeTruthy();
  });

  it('draws the first 72 hours, with the hours as a table too', async () => {
    renderPage([campaignMock(), statsMock()]);

    await screen.findByText('newsletter.stats.hourly.heading');

    const charts = screen.getAllByRole('img');
    expect(charts).toHaveLength(2);
    expect(within(charts[0]).getAllByTestId('hour')).toHaveLength(72);

    // Only the hours with a hit are listed.
    const hours = screen.getAllByText('newsletter.stats.hourly.hourLabel');
    expect(hours).toHaveLength(2);
    expect(
      within(hours[0].closest('tr') as HTMLElement).getByText('1’800')
    ).toBeTruthy();

    // The last tick sits at the right edge, with no room left to wrap into.
    const ticks = screen.getAllByText('newsletter.stats.hourly.tick');
    expect(ticks).toHaveLength(4);
    expect(getComputedStyle(ticks[3]).whiteSpace).toBe('nowrap');
  });

  it('breaks the send down by domain', async () => {
    renderPage([campaignMock(), statsMock()]);

    const domain = within(
      (await screen.findByText('gmail.com')).closest('tr') as HTMLElement
    );

    expect(domain.getByText('3’000')).toBeTruthy();
    expect(domain.getByText('2’980')).toBeTruthy();
    expect(domain.getByText('40%')).toBeTruthy();
    expect(domain.getByText('5%')).toBeTruthy();
  });

  it('explains frozen figures after the roll-up', async () => {
    renderPage([campaignMock(), statsMock({ rolledUp: true })]);

    expect(await screen.findByText('newsletter.stats.rolledUp')).toBeTruthy();
  });

  it('says why the report could not be loaded', async () => {
    renderPage([
      campaignMock(),
      {
        request: {
          query: NewsletterCampaignStatsDocument,
          variables: { id: 'campaign-1' },
        },
        result: {
          errors: [
            new GraphQLError('Feature "newsletter-smtp" is not enabled'),
          ],
        },
      },
    ]);

    expect(await screen.findByRole('alert')).toBeTruthy();
    // The issue's name still shows; only the figures are missing.
    expect(
      await screen.findByRole('heading', { level: 1, name: /Abendausgabe/ })
    ).toBeTruthy();
    expect(screen.queryByText('newsletter.stats.kpi.delivered')).toBeNull();
  });
});
