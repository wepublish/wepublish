import { render, screen } from '@testing-library/react';
import type { Data } from '@puckeditor/core';
import { ReportContext, ReportSection, type ReportState } from './report';

const data = {
  root: { props: { preheader: '' } },
  content: [],
} as unknown as Data;

vi.mock('@puckeditor/core', () => ({
  usePuck: () => ({ appState: { data } }),
}));

const report = {
  bytes: 2048,
  missingFooter: [],
  missingArticles: [],
  smtpProblems: [
    'Unbekannter Merge-Tag «*|FOO|*»',
    'Es fehlt ein Abmeldelink (*|UNSUB|*)',
  ],
};

const renderReport = (state: Partial<ReportState>) =>
  render(
    <ReportContext.Provider
      value={{ report, measured: null, error: '', ...state }}
    >
      <ReportSection />
    </ReportContext.Provider>
  );

describe('ReportSection', () => {
  it('lists what a send over SMTP could not fill, for an SMTP campaign', () => {
    renderReport({ smtp: true });

    expect(screen.getByText('Unbekannter Merge-Tag «*|FOO|*»')).toBeTruthy();
    expect(
      screen.getByText('Es fehlt ein Abmeldelink (*|UNSUB|*)')
    ).toBeTruthy();
    expect(
      screen
        .getByText('Unbekannter Merge-Tag «*|FOO|*»')
        .getAttribute('data-kind')
    ).toBe('error');
  });

  it('leaves the SMTP problems out of a Mailchimp campaign, which Mailchimp fills', () => {
    renderReport({ smtp: false });

    expect(screen.queryByText('Unbekannter Merge-Tag «*|FOO|*»')).toBeNull();
  });
});
