import { lookup as dnsLookup, LookupAddress } from 'node:dns';
import { BlockList, isIP, LookupFunction } from 'node:net';

class NotPublicAddressError extends Error {}

const PRIVATE_V4 = [
  '0.0.0.0/8',
  '10.0.0.0/8',
  '100.64.0.0/10',
  '127.0.0.0/8',
  '169.254.0.0/16',
  '172.16.0.0/12',
  '192.0.0.0/24',
  '192.0.2.0/24',
  '192.88.99.0/24',
  '192.168.0.0/16',
  '198.18.0.0/15',
  '198.51.100.0/24',
  '203.0.113.0/24',
  '224.0.0.0/4',
  '240.0.0.0/4',
];
const PUBLIC_V6 = '2000::/3';
const SPECIAL_V6 = ['2001::/23', '2001:db8::/32', '2002::/16', '3fff::/20'];

const networks = (ranges: string[], family: 'ipv4' | 'ipv6') => {
  const list = new BlockList();

  for (const range of ranges) {
    const [address, prefix] = range.split('/');
    list.addSubnet(address, Number(prefix), family);
  }

  return list;
};

const privateV4 = networks(PRIVATE_V4, 'ipv4');
const publicV6 = networks([PUBLIC_V6], 'ipv6');
const specialV6 = networks(SPECIAL_V6, 'ipv6');

export const isPublicAddress = (address: string) => {
  switch (isIP(address)) {
    case 4:
      return !privateV4.check(address, 'ipv4');
    case 6:
      return (
        publicV6.check(address, 'ipv6') && !specialV6.check(address, 'ipv6')
      );
    default:
      return false;
  }
};

/**
 * Whether the host of a url may be public by how it is written. A name can
 * still lead to an internal address: connect with `createPublicLookup` too.
 */
export const isPublicHost = (hostname: string) => {
  const host = hostname.replace(/^\[|\]$/g, '').replace(/\.$/, '');

  return isIP(host) ?
      isPublicAddress(host)
    : host.includes('.') &&
        !/\.(local|localhost|internal|intranet|lan|home|corp)$/i.test(host);
};

export const isNotPublicAddressError = (error: unknown): boolean =>
  error instanceof NotPublicAddressError ||
  (error instanceof AggregateError &&
    error.errors.some(isNotPublicAddressError)) ||
  (error instanceof Error &&
    !!error.cause &&
    isNotPublicAddressError(error.cause));

/**
 * A DNS lookup for the connection itself, so that the address that was checked
 * is the one connected to.
 */
export const createPublicLookup =
  (
    lookup: typeof dnsLookup = dnsLookup,
    isPublic: (address: string) => boolean = isPublicAddress
  ): LookupFunction =>
  (host, options, callback) =>
    lookup(host, { ...options, all: true }, (error, addresses) => {
      const found = (addresses ?? []) as LookupAddress[];

      if (error || !found.length) {
        callback(error ?? new Error('No address'), []);
      } else if (!found.every(({ address }) => isPublic(address))) {
        callback(new NotPublicAddressError(), []);
      } else if (options.all) {
        callback(null, found);
      } else {
        callback(null, found[0].address, found[0].family);
      }
    });
