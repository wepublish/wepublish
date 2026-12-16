import { BlockList, isIP } from 'node:net';
import { NewsletterEventVerdict } from '@prisma/client';
import { HONEYPOT_POSITION } from '../tokens/newsletter-token';
import { MACHINE_RANGES, MachineRange } from './machine-ranges';

/** Honeypot window, in both directions (rule 2). */
export const HONEYPOT_WINDOW_MS = 60_000;
/** Rule 5: nobody reads a mail within a minute of its send. */
const TOO_SOON_MS = 60_000;
/** Rule 6: three different links within this window. */
const LINK_BURST_MS = 5_000;
const LINK_BURST_LINKS = 3;

const IMAGE_PROXY = /GoogleImageProxy|YahooMailProxy/i;
/** What Mail Privacy Protection sends; to be confirmed by the calibration. */
const APPLE_MINIMAL_UA = /^Mozilla\/5\.0$/;

export interface Hit {
  type: 'open' | 'click';
  method: string;
  /** Clicks only; `HONEYPOT_POSITION` for the honeypot. */
  linkPosition: number | null;
  userAgent: string | null;
  ip: string | null;
  at: Date;
}

/** An earlier open or click of the same delivery. */
export interface PriorEvent {
  id: string;
  type: 'open' | 'click';
  linkPosition: number | null;
  verdict: NewsletterEventVerdict | null;
  occurredAt: Date;
}

export interface Classification {
  verdict: NewsletterEventVerdict;
  /** The rules that fired, stored on the event. */
  reasons: string[];
  /** Recorded events to turn into `scanner` (§6.7, reclassification). */
  reclassify: { ids: string[]; reason: 'honeypot-burst' | 'link-burst' } | null;
}

/** `::ffff:1.2.3.4` is an IPv4 address. */
const normalise = (ip: string | null) => {
  const address = ip?.trim().replace(/^::ffff:(?=\d+\.\d+\.\d+\.\d+$)/i, '');

  return address && isIP(address) ? address : null;
};

const expandIpv6 = (ip: string) => {
  const [head, tail = ''] = ip.split('::');
  const left = head ? head.split(':') : [];
  const right = ip.includes('::') && tail ? tail.split(':') : [];
  const missing = ip.includes('::') ? 8 - left.length - right.length : 0;

  return [...left, ...Array(missing).fill('0'), ...right];
};

/** What an event keeps of an address (P14): a /24 or a /48. */
export function ipPrefixOf(ip: string | null): string | null {
  const address = normalise(ip);

  if (!address) {
    return null;
  }

  if (isIP(address) === 4) {
    return `${address.split('.').slice(0, 3).join('.')}.0/24`;
  }

  const groups = expandIpv6(address)
    .slice(0, 3)
    .map(group => group.toLowerCase().replace(/^0+(?=.)/, ''));

  return `${groups.join(':')}::/48`;
}

const listsByKind = new WeakMap<MachineRange[], Map<string, BlockList>>();

/** The owner of the first range of that kind holding the address. */
function ownerIn(
  ranges: MachineRange[],
  kind: MachineRange['kind'],
  ip: string | null
): string | null {
  const address = normalise(ip);

  if (!address) {
    return null;
  }

  let byOwner = listsByKind.get(ranges);

  if (!byOwner) {
    byOwner = new Map();

    for (const range of ranges) {
      const key = `${range.kind}\u0000${range.owner}`;
      const list = byOwner.get(key) ?? new BlockList();
      const [network, prefix] = range.cidr.split('/');
      list.addSubnet(
        network,
        Number(prefix),
        isIP(network) === 6 ? 'ipv6' : 'ipv4'
      );
      byOwner.set(key, list);
    }

    listsByKind.set(ranges, byOwner);
  }

  const family = isIP(address) === 6 ? 'ipv6' : 'ipv4';

  for (const [key, list] of byOwner) {
    const [rangeKind, owner] = key.split('\u0000');

    if (rangeKind === kind && list.check(address, family)) {
      return owner;
    }
  }

  return null;
}

const machine = (
  reasons: string[],
  reclassify: Classification['reclassify'] = null
): Classification => ({
  verdict: NewsletterEventVerdict.scanner,
  reasons,
  reclassify,
});

/**
 * The classifier of §6.7: the first matching rule wins. `likelyHuman` is
 * what is left when no machine rule fires, not a proof. Pure, so the
 * thresholds can be pinned in specs once the calibration has set them.
 */
export function classifyHit(
  hit: Hit,
  delivery: { sentAt: Date | null },
  recent: PriorEvent[],
  ranges: MachineRange[] = MACHINE_RANGES
): Classification {
  const at = hit.at.getTime();
  // Either side: hits of one delivery arrive together, and the one that
  // waited for the row lock may carry the earlier time.
  const near = (event: PriorEvent, windowMs: number) =>
    Math.abs(at - event.occurredAt.getTime()) <= windowMs;

  // 1.
  if (hit.method.toUpperCase() === 'HEAD') {
    return machine(['head']);
  }

  // 2.
  if (hit.linkPosition === HONEYPOT_POSITION) {
    const ids = recent
      .filter(
        event =>
          event.verdict !== NewsletterEventVerdict.scanner &&
          near(event, HONEYPOT_WINDOW_MS)
      )
      .map(event => event.id);

    return machine(
      ['honeypot'],
      ids.length ? { ids, reason: 'honeypot-burst' } : null
    );
  }

  if (
    recent.some(
      event =>
        event.linkPosition === HONEYPOT_POSITION &&
        near(event, HONEYPOT_WINDOW_MS)
    )
  ) {
    return machine(['honeypot-burst']);
  }

  // 3.
  if (hit.userAgent && IMAGE_PROXY.test(hit.userAgent)) {
    return {
      verdict: NewsletterEventVerdict.likelyHuman,
      reasons: ['image-proxy'],
      reclassify: null,
    };
  }

  // 4.
  if (
    hit.type === 'open' &&
    APPLE_MINIMAL_UA.test(hit.userAgent?.trim() ?? '') &&
    ownerIn(ranges, 'apple', hit.ip)
  ) {
    return {
      verdict: NewsletterEventVerdict.appleMpp,
      reasons: ['apple-mpp'],
      reclassify: null,
    };
  }

  // 5.
  if (delivery.sentAt && at - delivery.sentAt.getTime() < TOO_SOON_MS) {
    return machine(['too-soon']);
  }

  // 6.
  if (hit.type === 'click') {
    const burst = recent.filter(
      event =>
        event.type === 'click' &&
        event.linkPosition !== HONEYPOT_POSITION &&
        near(event, LINK_BURST_MS)
    );
    const links = new Set([
      hit.linkPosition,
      ...burst.map(event => event.linkPosition),
    ]);

    if (links.size >= LINK_BURST_LINKS) {
      const ids = burst
        .filter(event => event.verdict !== NewsletterEventVerdict.scanner)
        .map(event => event.id);

      return machine(
        ['link-burst'],
        ids.length ? { ids, reason: 'link-burst' } : null
      );
    }
  }

  // 7.
  const scanner = ownerIn(ranges, 'scanner', hit.ip);

  if (scanner) {
    return machine([`scanner-range:${scanner}`]);
  }

  // 8.
  return {
    verdict: NewsletterEventVerdict.likelyHuman,
    reasons: [],
    reclassify: null,
  };
}
