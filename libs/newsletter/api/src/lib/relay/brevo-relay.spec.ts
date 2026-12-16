import { parseBrevoEvents } from './brevo-relay';

describe('parseBrevoEvents', () => {
  it('turns Brevo events into ours, keyed by message, event and time', () => {
    expect(
      parseBrevoEvents([
        {
          event: 'hard_bounce',
          email: 'a@example.ch',
          'message-id': '<m1@relay>',
          ts_event: 1765800000,
          reason: '550 5.1.1 unknown',
          'X-Mailin-custom': 'd1',
        },
        { event: 'spam', 'message-id': '<m2@relay>', ts_event: 1765800001 },
      ])
    ).toEqual([
      {
        deliveryId: 'd1',
        messageId: 'm1@relay',
        type: 'hardBounce',
        evidence: 'hardBounce',
        detail: '550 5.1.1 unknown',
        occurredAt: new Date(1765800000 * 1000),
        providerEventId: 'brevo:<m1@relay>:hard_bounce:1765800000',
      },
      {
        deliveryId: null,
        messageId: 'm2@relay',
        type: 'complaint',
        evidence: 'spamComplaint',
        detail: null,
        occurredAt: new Date(1765800001 * 1000),
        providerEventId: 'brevo:<m2@relay>:spam:1765800001',
      },
    ]);
  });

  it.each([
    ['delivered', 'delivered', null],
    ['soft_bounce', 'softBounce', null],
    ['invalid_email', 'hardBounce', 'invalid'],
    ['blocked', 'blocked', null],
    ['unsubscribed', 'unsubscribe', 'optedOut'],
  ])('maps %s', (event, type, evidence) => {
    expect(
      parseBrevoEvents({
        event,
        'message-id': '<m@r>',
        ts_event: 1,
        'X-Mailin-custom': 'd',
      })
    ).toEqual([expect.objectContaining({ type, evidence })]);
  });

  it('drops what it cannot use: opens, clicks, unknown events, events it cannot tie to a mail', () => {
    expect(
      parseBrevoEvents([
        { event: 'opened', 'X-Mailin-custom': 'd' },
        { event: 'click', 'X-Mailin-custom': 'd' },
        { event: 'whatever', 'X-Mailin-custom': 'd' },
        { event: 'delivered' },
        null,
        'garbage',
      ])
    ).toEqual([]);
  });
});
