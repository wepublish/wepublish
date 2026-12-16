import { NewsletterTokens, trackingKeysFromEnv } from './newsletter-token';

const KEY_1 = 'a'.repeat(32);
const KEY_2 = 'b'.repeat(40);
const DELIVERY = '0190f5a2-b3c4-7d5e-8f6a-7b8c9d0e1f2a';

describe('NewsletterTokens', () => {
  const tokens = new NewsletterTokens(
    trackingKeysFromEnv({
      NEWSLETTER_TRACKING_SECRET: KEY_1,
    })
  );

  it.each([
    [{ kind: 'open', id: DELIVERY }],
    [{ kind: 'click', id: DELIVERY, link: 3 }],
    [{ kind: 'click', id: DELIVERY, link: 0xffff }],
    [{ kind: 'unsubscribe', id: DELIVERY }],
    [{ kind: 'web', id: DELIVERY }],
  ] as const)('reads back what it signs: %j', payload => {
    const token = tokens.sign(payload);

    expect(token).toMatch(/^[A-Za-z0-9_-]{40}$/);
    expect(tokens.verify(token)).toEqual({ link: 0, ...payload });
  });

  it('refuses a token whose bytes were changed', () => {
    const token = tokens.sign({ kind: 'click', id: DELIVERY, link: 3 });
    const bytes = Buffer.from(token, 'base64url');
    bytes[19] ^= 1;

    expect(tokens.verify(bytes.toString('base64url'))).toBeNull();
  });

  it.each(['', 'abc', 'x'.repeat(40), '!'.repeat(40)])('refuses %j', token => {
    expect(tokens.verify(token)).toBeNull();
  });

  it('refuses a token signed with another key', () => {
    const other = new NewsletterTokens(
      trackingKeysFromEnv({ NEWSLETTER_TRACKING_SECRET: 'c'.repeat(32) })
    );

    expect(
      tokens.verify(other.sign({ kind: 'open', id: DELIVERY }))
    ).toBeNull();
  });

  it('signs with the newest key and still reads the older ones', () => {
    const rotated = new NewsletterTokens(
      trackingKeysFromEnv({
        NEWSLETTER_TRACKING_SECRET: KEY_1,
        NEWSLETTER_TRACKING_SECRET_V2: KEY_2,
      })
    );
    const old = tokens.sign({ kind: 'unsubscribe', id: DELIVERY });
    const fresh = rotated.sign({ kind: 'unsubscribe', id: DELIVERY });

    expect(Buffer.from(fresh, 'base64url')[0]).toBe(2);
    expect(rotated.verify(old)).toEqual({
      kind: 'unsubscribe',
      id: DELIVERY,
      link: 0,
    });
    expect(tokens.verify(fresh)).toBeNull();
  });
});

describe('trackingKeysFromEnv', () => {
  it('reads nothing without a secret', () => {
    expect(trackingKeysFromEnv({}).size).toBe(0);
  });

  it('refuses a short secret', () => {
    expect(() =>
      trackingKeysFromEnv({ NEWSLETTER_TRACKING_SECRET: 'short' })
    ).toThrow('NEWSLETTER_TRACKING_SECRET must be at least 32 bytes');
  });
});
