import { HONEYPOT_POSITION } from '../tokens/newsletter-token';
import { classifyHit, Hit, ipPrefixOf, PriorEvent } from './classify-hit';
import { MachineRange } from './machine-ranges';

const SENT = new Date('2026-12-15T08:00:00Z');
const at = (seconds: number) => new Date(SENT.getTime() + seconds * 1000);

const RANGES: MachineRange[] = [
  { cidr: '17.0.0.0/8', owner: 'Apple', kind: 'apple', source: 'test' },
  { cidr: '40.94.0.0/16', owner: 'Defender', kind: 'scanner', source: 'test' },
  { cidr: '2a01:111::/32', owner: 'Defender', kind: 'scanner', source: 'test' },
];

const hit = (data: Partial<Hit> = {}): Hit => ({
  type: 'open',
  method: 'GET',
  linkPosition: null,
  userAgent: 'Mozilla/5.0 (Windows NT 10.0) Thunderbird/128.0',
  ip: '85.1.2.3',
  at: at(600),
  ...data,
});

const prior = (data: Partial<PriorEvent> & { id: string }): PriorEvent => ({
  type: 'click',
  linkPosition: 1,
  verdict: 'likelyHuman',
  occurredAt: at(590),
  ...data,
});

const classify = (h: Hit, recent: PriorEvent[] = []) =>
  classifyHit(h, { sentAt: SENT }, recent, RANGES);

describe('classifyHit', () => {
  it('takes what no machine rule catches as likely human', () => {
    expect(classify(hit())).toEqual({
      verdict: 'likelyHuman',
      reasons: [],
      reclassify: null,
    });
  });

  it('1. a HEAD request is a scanner', () => {
    expect(classify(hit({ method: 'HEAD' })).verdict).toBe('scanner');
    expect(classify(hit({ method: 'HEAD' })).reasons).toEqual(['head']);
  });

  it('2. the honeypot is a scanner, and so is everything 60 s before it', () => {
    const result = classify(
      hit({ type: 'click', linkPosition: HONEYPOT_POSITION }),
      [
        prior({ id: 'long-before', occurredAt: at(500) }),
        prior({ id: 'click', occurredAt: at(570) }),
        prior({
          id: 'open',
          type: 'open',
          linkPosition: null,
          occurredAt: at(580),
        }),
        prior({ id: 'already', verdict: 'scanner', occurredAt: at(590) }),
      ]
    );

    expect(result).toEqual({
      verdict: 'scanner',
      reasons: ['honeypot'],
      reclassify: { ids: ['click', 'open'], reason: 'honeypot-burst' },
    });
  });

  it('2. a hit within 60 s after the honeypot is a scanner', () => {
    const honeypot = prior({
      id: 'h',
      linkPosition: HONEYPOT_POSITION,
      verdict: 'scanner',
      occurredAt: at(550),
    });

    expect(classify(hit({ type: 'click' }), [honeypot]).reasons).toEqual([
      'honeypot-burst',
    ]);
    expect(
      classify(hit({ type: 'click', at: at(611) }), [honeypot]).verdict
    ).toBe('likelyHuman');
  });

  it('3. the Gmail and Yahoo image proxies are human, whatever their address', () => {
    for (const userAgent of [
      'Mozilla/5.0 (Windows NT 5.1; rv:11.0) Gecko Firefox/11.0 (via ggpht.com GoogleImageProxy)',
      'YahooMailProxy; https://help.yahoo.com/kb/yahoo-mail-proxy-SLN28749.html',
    ]) {
      expect(
        classify(hit({ userAgent, ip: '40.94.1.1', at: at(10) }))
      ).toMatchObject({ verdict: 'likelyHuman', reasons: ['image-proxy'] });
    }
  });

  it("4. an open from Apple's network with its minimal user agent is Mail Privacy Protection, even at once", () => {
    expect(
      classify(hit({ ip: '17.58.1.2', userAgent: 'Mozilla/5.0', at: at(5) }))
    ).toMatchObject({ verdict: 'appleMpp', reasons: ['apple-mpp'] });
    // a click from there is a reader on Apple's network
    expect(
      classify(
        hit({
          type: 'click',
          linkPosition: 1,
          ip: '17.58.1.2',
          userAgent: 'Mozilla/5.0',
        })
      ).verdict
    ).toBe('likelyHuman');
    // a full browser user agent is not the proxy
    expect(classify(hit({ ip: '17.58.1.2' })).verdict).toBe('likelyHuman');
  });

  it('5. a hit within 60 s of the send is a scanner', () => {
    expect(classify(hit({ at: at(59) }))).toMatchObject({
      verdict: 'scanner',
      reasons: ['too-soon'],
    });
    expect(classify(hit({ at: at(61) })).verdict).toBe('likelyHuman');
    expect(
      classifyHit(hit({ at: at(1) }), { sentAt: null }, [], RANGES).verdict
    ).toBe('likelyHuman');
  });

  it('6. three different links within 5 s are a scanner, the earlier two included', () => {
    const result = classify(hit({ type: 'click', linkPosition: 3 }), [
      prior({ id: 'a', linkPosition: 1, occurredAt: at(596) }),
      prior({ id: 'b', linkPosition: 2, occurredAt: at(598) }),
      prior({ id: 'old', linkPosition: 4, occurredAt: at(590) }),
    ]);

    expect(result).toEqual({
      verdict: 'scanner',
      reasons: ['link-burst'],
      reclassify: { ids: ['a', 'b'], reason: 'link-burst' },
    });
  });

  it('6. counts the burst on both sides: a hit that waited for the lock may be older than what it reads', () => {
    expect(
      classify(hit({ type: 'click', linkPosition: 3 }), [
        prior({ id: 'a', linkPosition: 1, occurredAt: at(600.004) }),
        prior({ id: 'b', linkPosition: 2, occurredAt: at(600.002) }),
      ]).reasons
    ).toEqual(['link-burst']);
  });

  it('6. the same link three times is a reader clicking again', () => {
    expect(
      classify(hit({ type: 'click', linkPosition: 1 }), [
        prior({ id: 'a', linkPosition: 1, occurredAt: at(597) }),
        prior({ id: 'b', linkPosition: 1, occurredAt: at(599) }),
      ]).verdict
    ).toBe('likelyHuman');
  });

  it('7. an address in a known scanner range is a scanner', () => {
    for (const ip of ['40.94.12.1', '2a01:111:f400::1', '::ffff:40.94.3.4']) {
      expect(classify(hit({ ip }))).toMatchObject({
        verdict: 'scanner',
        reasons: ['scanner-range:Defender'],
      });
    }
  });
});

describe('ipPrefixOf', () => {
  it('keeps a /24 of IPv4 and a /48 of IPv6, nothing of anything else', () => {
    expect(ipPrefixOf('85.1.2.3')).toBe('85.1.2.0/24');
    expect(ipPrefixOf('::ffff:85.1.2.3')).toBe('85.1.2.0/24');
    expect(ipPrefixOf('2001:db8:abcd:12::1')).toBe('2001:db8:abcd::/48');
    expect(ipPrefixOf('2001:db8::1')).toBe('2001:db8:0::/48');
    expect(ipPrefixOf('nonsense')).toBeNull();
    expect(ipPrefixOf(null)).toBeNull();
  });
});
