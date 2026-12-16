import {
  NewsletterSendAlert,
  NewsletterSendStatus,
} from '@wepublish/editor/api';
import {
  canSchedule,
  durationOf,
  expectedEnd,
  parseEmails,
  pollIntervalOf,
  preheaderOf,
  sendControls,
  utmCampaignOf,
} from './send';

describe('expectedEnd', () => {
  it('is the start plus the mails ahead and the recipients at the relay rate', () => {
    const start = new Date('2026-12-14T17:00:00.000Z');

    expect(
      expectedEnd(start, {
        recipients: 8000,
        queuedAhead: 412,
        ratePerHour: 1000,
      })
    ).toEqual({
      end: new Date('2026-12-15T01:24:43.200Z'),
      hours: 8.412,
    });
  });

  it('knows no end without a rate', () => {
    expect(
      expectedEnd(new Date(), {
        recipients: 10,
        queuedAhead: 0,
        ratePerHour: 0,
      })
    ).toBeNull();
  });
});

describe('durationOf', () => {
  it('rounds to whole minutes and splits off the hours', () => {
    expect(durationOf(8.412)).toEqual({ hours: 8, minutes: 25 });
    expect(durationOf(0.25)).toEqual({ hours: 0, minutes: 15 });
    expect(durationOf(1.999)).toEqual({ hours: 2, minutes: 0 });
  });

  it('says at least one minute for a handful of mails', () => {
    expect(durationOf(0.0001)).toEqual({ hours: 0, minutes: 1 });
  });
});

describe('canSchedule', () => {
  it('schedules a campaign that was never sent, or failed or was cancelled before the start', () => {
    expect(canSchedule({ sendStatus: null, startedAt: null })).toBe(true);
    expect(
      canSchedule({ sendStatus: NewsletterSendStatus.Failed, startedAt: null })
    ).toBe(true);
    expect(
      canSchedule({
        sendStatus: NewsletterSendStatus.Canceled,
        startedAt: null,
      })
    ).toBe(true);
  });

  it('never schedules one again once it started, or while it is under way', () => {
    expect(
      canSchedule({
        sendStatus: NewsletterSendStatus.Canceled,
        startedAt: '2026-12-14T17:00:00.000Z',
      })
    ).toBe(false);
    expect(
      canSchedule({
        sendStatus: NewsletterSendStatus.Scheduled,
        startedAt: null,
      })
    ).toBe(false);
    expect(
      canSchedule({
        sendStatus: NewsletterSendStatus.Sent,
        startedAt: '2026-12-14T17:00:00.000Z',
      })
    ).toBe(false);
  });
});

describe('sendControls', () => {
  it('pauses and cancels a running send', () => {
    expect(
      sendControls({
        sendStatus: NewsletterSendStatus.Sending,
        sendAlert: null,
      })
    ).toEqual({ pause: true, resume: false, cancel: true });
  });

  it('resumes and cancels a paused send', () => {
    expect(
      sendControls({ sendStatus: NewsletterSendStatus.Paused, sendAlert: null })
    ).toEqual({ pause: false, resume: true, cancel: true });
  });

  it('offers resume as the way out of an alert', () => {
    expect(
      sendControls({
        sendStatus: NewsletterSendStatus.Sending,
        sendAlert: NewsletterSendAlert.Stalled,
      })
    ).toEqual({ pause: true, resume: true, cancel: true });
    expect(
      sendControls({
        sendStatus: NewsletterSendStatus.Scheduled,
        sendAlert: NewsletterSendAlert.Overdue,
      })
    ).toEqual({ pause: false, resume: true, cancel: true });
  });

  it('cancels a scheduled send before its start', () => {
    expect(
      sendControls({
        sendStatus: NewsletterSendStatus.Scheduled,
        sendAlert: null,
      })
    ).toEqual({ pause: false, resume: false, cancel: true });
  });

  it('offers nothing for a send that is over', () => {
    for (const sendStatus of [
      NewsletterSendStatus.Sent,
      NewsletterSendStatus.Canceled,
      NewsletterSendStatus.Failed,
      null,
    ]) {
      expect(sendControls({ sendStatus, sendAlert: null })).toEqual({
        pause: false,
        resume: false,
        cancel: false,
      });
    }
  });
});

describe('pollIntervalOf', () => {
  it('polls often while the send moves and rarely while it waits for its time', () => {
    expect(pollIntervalOf(NewsletterSendStatus.Preparing)).toBe(5000);
    expect(pollIntervalOf(NewsletterSendStatus.Sending)).toBe(5000);
    expect(pollIntervalOf(NewsletterSendStatus.Scheduled)).toBe(30000);
  });

  it('polls often for a send that is due, as one sent «now» is at first', () => {
    const now = new Date('2026-12-14T17:00:00.000Z');

    expect(
      pollIntervalOf(
        NewsletterSendStatus.Scheduled,
        '2026-12-14T17:00:30.000Z',
        now
      )
    ).toBe(5000);
    expect(
      pollIntervalOf(
        NewsletterSendStatus.Scheduled,
        '2026-12-14T16:59:00.000Z',
        now
      )
    ).toBe(5000);
    expect(
      pollIntervalOf(
        NewsletterSendStatus.Scheduled,
        '2026-12-14T18:00:00.000Z',
        now
      )
    ).toBe(30000);
  });

  it('stops polling once nothing moves by itself', () => {
    expect(pollIntervalOf(NewsletterSendStatus.Paused)).toBe(0);
    expect(pollIntervalOf(NewsletterSendStatus.Sent)).toBe(0);
    expect(pollIntervalOf(null)).toBe(0);
  });
});

describe('parseEmails', () => {
  it('splits on commas, semicolons, spaces and line breaks, once per address', () => {
    expect(
      parseEmails('a@example.ch, b@example.ch;c@example.ch\nA@example.ch  ')
    ).toEqual(['a@example.ch', 'b@example.ch', 'c@example.ch']);
  });

  it('gives nothing for blank input', () => {
    expect(parseEmails(' \n ')).toEqual([]);
  });
});

describe('utmCampaignOf', () => {
  it('slugifies the title', () => {
    expect(utmCampaignOf('Ausgabe 14. Dezember: Gemeinderat & Café')).toBe(
      'ausgabe-14-dezember-gemeinderat-cafe'
    );
  });
});

describe('preheaderOf', () => {
  it('reads the preheader at the top of the document', () => {
    expect(preheaderOf({ preheader: 'Gemeinderat', blocks: [] })).toBe(
      'Gemeinderat'
    );
  });

  it('gives an empty preheader for a document without one', () => {
    expect(preheaderOf({ blocks: [] })).toBe('');
    expect(preheaderOf(null)).toBe('');
  });
});
