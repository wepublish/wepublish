import { lookup as dnsLookup } from 'dns/promises';
import { isIP } from 'net';
import ipaddr from 'ipaddr.js';
import { isLoadTestAllowed } from '@wepublish/utils/api';

/**
 * Webhook URLs are entered by users, and the API sends requests to them from
 * inside our network. This guard keeps those requests away from everything
 * that is not a public host: internal services, the cloud metadata endpoint,
 * the API itself.
 */
export class OutgoingRequestRefusedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'OutgoingRequestRefusedError';
  }
}

export type ResolvedAddress = { address: string; family: number };
export type HostLookup = (hostname: string) => Promise<ResolvedAddress[]>;

export type GuardOptions = {
  /** Lets http, any port and private addresses through. Tests and e2e only. */
  allowPrivateTargets: boolean;
  lookup?: HostLookup;
};

const ALLOWED_PORTS = ['', '443', '8443'];

/**
 * `WEBHOOK_ALLOW_PRIVATE_TARGETS=true` relaxes the guard so tests and e2e can
 * deliver to a local receiver. Refused wherever something real could be
 * reached: the same environments as load tests, and never an environment
 * that does not declare itself.
 */
export const privateTargetsAllowed = (
  env: Record<string, string | undefined> = process.env
): boolean =>
  env['WEBHOOK_ALLOW_PRIVATE_TARGETS'] === 'true' && isLoadTestAllowed(env);

/**
 * Only plain unicast addresses pass. Everything `ipaddr.js` puts in a special
 * range is refused: private, loopback, link-local (the metadata address is
 * one), carrier-grade NAT, unique local, multicast, and every IPv6 form that
 * wraps an IPv4 address (IPv4-mapped, NAT64, 6to4, Teredo), because the
 * wrapped address would escape the check.
 */
export const isPublicAddress = (address: string): boolean =>
  isIP(address) !== 0 && ipaddr.parse(address).range() === 'unicast';

/** The checks that need no network: scheme, port and credentials. */
export const assertAllowedUrl = (
  raw: string,
  { allowPrivateTargets }: Pick<GuardOptions, 'allowPrivateTargets'>
): URL => {
  let url: URL;

  try {
    url = new URL(raw);
  } catch {
    throw new OutgoingRequestRefusedError('The URL is not valid.');
  }

  if (url.username || url.password) {
    throw new OutgoingRequestRefusedError(
      'The URL must not contain a user name or password.'
    );
  }

  if (allowPrivateTargets) {
    if (url.protocol !== 'https:' && url.protocol !== 'http:') {
      throw new OutgoingRequestRefusedError('The URL must use http or https.');
    }

    return url;
  }

  if (url.protocol !== 'https:') {
    throw new OutgoingRequestRefusedError('The URL must use https.');
  }

  if (!ALLOWED_PORTS.includes(url.port)) {
    throw new OutgoingRequestRefusedError('The URL must use port 443 or 8443.');
  }

  return url;
};

const systemLookup: HostLookup = hostname =>
  dnsLookup(hostname, { all: true, verbatim: true });

/**
 * Checks the URL and every address its host resolves to, and returns the
 * address to connect to. The caller must connect to exactly that address:
 * resolving the name again for the connection would let a DNS answer that
 * changed in between point the request somewhere else.
 */
export const resolveTarget = async (
  raw: string,
  { allowPrivateTargets, lookup = systemLookup }: GuardOptions
): Promise<{ url: URL } & ResolvedAddress> => {
  const url = assertAllowedUrl(raw, { allowPrivateTargets });
  const hostname = url.hostname.replace(/^\[|\]$/g, '');
  const literal = isIP(hostname);

  let addresses: ResolvedAddress[];

  if (literal) {
    addresses = [{ address: hostname, family: literal }];
  } else {
    try {
      addresses = await lookup(hostname);
    } catch {
      addresses = [];
    }
  }

  if (!addresses.length) {
    throw new OutgoingRequestRefusedError(
      `The host ${hostname} could not be resolved.`
    );
  }

  if (
    !allowPrivateTargets &&
    !addresses.every(({ address }) => isPublicAddress(address))
  ) {
    throw new OutgoingRequestRefusedError(
      `The host ${hostname} is not a public address.`
    );
  }

  return { url, ...addresses[0] };
};
