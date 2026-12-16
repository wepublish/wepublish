import { NewsletterSkipReason } from '@wepublish/editor/api';
import { formatRate } from './format';
import {
  complaintWarning,
  fillHours,
  linkLabel,
  relayGapWarning,
  skipReasonKey,
} from './stats';

describe('formatRate', () => {
  it('shows a fraction as a percentage with one decimal', () => {
    expect(formatRate(0.4134, 'de')).toBe('41.3%');
    expect(formatRate(0.4134, 'fr')).toBe('41,3%');
  });

  it('keeps two decimals for the small rates that need them', () => {
    expect(formatRate(0.0012, 'de', 2)).toBe('0.12%');
  });

  it('shows a dash when there was nothing to divide by', () => {
    expect(formatRate(null, 'de')).toBe('—');
    expect(formatRate(undefined, 'de')).toBe('—');
  });
});

describe('fillHours', () => {
  it('gives all 72 hours, with zeros where the API left an hour out', () => {
    const hours = fillHours([
      { hour: 0, opens: 5, clicks: 1 },
      { hour: 3, opens: 2, clicks: 0 },
    ]);

    expect(hours).toHaveLength(72);
    expect(hours[0]).toEqual({ hour: 0, opens: 5, clicks: 1 });
    expect(hours[1]).toEqual({ hour: 1, opens: 0, clicks: 0 });
    expect(hours[3]).toEqual({ hour: 3, opens: 2, clicks: 0 });
    expect(hours[71]).toEqual({ hour: 71, opens: 0, clicks: 0 });
  });

  it('ignores hours outside the first 72', () => {
    expect(
      fillHours([{ hour: 72, opens: 9, clicks: 9 }]).every(
        hour => hour.opens === 0
      )
    ).toBe(true);
  });
});

describe('complaintWarning', () => {
  it('warns above 0.1 %', () => {
    expect(complaintWarning(0.0011)).toBe(true);
  });

  it('stays quiet at or below 0.1 % and without a rate', () => {
    expect(complaintWarning(0.001)).toBe(false);
    expect(complaintWarning(0)).toBe(false);
    expect(complaintWarning(null)).toBe(false);
  });
});

describe('relayGapWarning', () => {
  const now = new Date('2026-12-15T12:00:00.000Z');
  const finishedAt = '2026-12-15T10:00:00.000Z';

  it('warns when the relay confirmed less than half an hour after the end', () => {
    expect(
      relayGapWarning({ delivered: 100, confirmedByRelay: 40 }, finishedAt, now)
    ).toBe(true);
  });

  it('stays quiet while most deliveries are confirmed', () => {
    expect(
      relayGapWarning({ delivered: 100, confirmedByRelay: 50 }, finishedAt, now)
    ).toBe(false);
  });

  it('gives the webhooks an hour after the send has finished', () => {
    expect(
      relayGapWarning(
        { delivered: 100, confirmedByRelay: 0 },
        '2026-12-15T11:30:00.000Z',
        now
      )
    ).toBe(false);
    expect(
      relayGapWarning({ delivered: 100, confirmedByRelay: 0 }, null, now)
    ).toBe(false);
  });

  it('has nothing to say about a send that delivered nothing', () => {
    expect(
      relayGapWarning({ delivered: 0, confirmedByRelay: 0 }, finishedAt, now)
    ).toBe(false);
  });
});

describe('skipReasonKey', () => {
  it('has a label key for every reason', () => {
    expect(Object.values(NewsletterSkipReason).map(skipReasonKey)).toEqual(
      Object.values(NewsletterSkipReason).map(
        reason => `newsletter.stats.skipReason.${reason}`
      )
    );
  });
});

describe('linkLabel', () => {
  it('is the link text without invisible characters around it', () => {
    expect(
      linkLabel({ label: 'Zum Artikel \u200b', url: 'https://example.ch/a' })
    ).toBe('Zum Artikel');
  });

  it('falls back to the address when the link has no text', () => {
    expect(linkLabel({ label: ' \u200b', url: 'https://example.ch/a' })).toBe(
      'https://example.ch/a'
    );
    expect(linkLabel({ label: null, url: 'https://example.ch/a' })).toBe(
      'https://example.ch/a'
    );
  });
});
