import { lookup } from 'node:dns/promises';
import { BlockList, isIP } from 'node:net';

export type LookupAll = (
  hostname: string
) => Promise<{ address: string; family: number }[]>;

const lookupAll: LookupAll = hostname => lookup(hostname, { all: true });

const blocked = new BlockList();

blocked.addSubnet('0.0.0.0', 8, 'ipv4');
blocked.addSubnet('10.0.0.0', 8, 'ipv4');
blocked.addSubnet('100.64.0.0', 10, 'ipv4');
blocked.addSubnet('127.0.0.0', 8, 'ipv4');
blocked.addSubnet('169.254.0.0', 16, 'ipv4');
blocked.addSubnet('172.16.0.0', 12, 'ipv4');
blocked.addSubnet('192.168.0.0', 16, 'ipv4');
blocked.addSubnet('224.0.0.0', 3, 'ipv4');
blocked.addAddress('::', 'ipv6');
blocked.addAddress('::1', 'ipv6');
blocked.addSubnet('fc00::', 7, 'ipv6');
blocked.addSubnet('fe80::', 10, 'ipv6');
blocked.addSubnet('ff00::', 8, 'ipv6');

const mappedIPv4 = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i;

const isBlocked = (address: string) => {
  const mapped = mappedIPv4.exec(address)?.[1];

  if (mapped) {
    return blocked.check(mapped, 'ipv4');
  }

  return blocked.check(address, isIP(address) === 6 ? 'ipv6' : 'ipv4');
};

export async function assertPublicImageUrl(
  url: string,
  resolve: LookupAll = lookupAll
) {
  let parsed: URL;

  try {
    parsed = new URL(url);
  } catch {
    throw new Error(`Not a valid URL: ${url}`);
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Only http and https images can be uploaded');
  }

  const hostname = parsed.hostname.replace(/^\[|\]$/g, '');
  const addresses =
    isIP(hostname) ?
      [{ address: hostname, family: isIP(hostname) }]
    : await resolve(hostname);

  if (
    !addresses.length ||
    addresses.some(({ address }) => isBlocked(address))
  ) {
    throw new Error('Images can only be uploaded from public addresses');
  }
}

export type DownloadedImage = {
  filename: string;
  mimetype: string;
  arrayBuffer: ArrayBuffer;
};

type DownloadOptions = {
  resolve?: LookupAll;
  fetchImpl?: typeof fetch;
  maxBytes?: number;
  maxRedirects?: number;
};

const MAX_IMAGE_BYTES = 15 * 1024 * 1024;

const filenameOf = (url: string) =>
  decodeURIComponent(new URL(url).pathname.split('/').pop() || 'image');

export async function downloadImage(
  url: string,
  {
    resolve = lookupAll,
    fetchImpl = fetch,
    maxBytes = MAX_IMAGE_BYTES,
    maxRedirects = 3,
  }: DownloadOptions = {}
): Promise<DownloadedImage> {
  let current = url;

  for (let redirects = 0; ; redirects++) {
    await assertPublicImageUrl(current, resolve);

    const response = await fetchImpl(current, {
      redirect: 'manual',
      signal: AbortSignal.timeout(30_000),
    });
    const location = response.headers.get('location');

    if (response.status >= 300 && response.status < 400 && location) {
      if (redirects >= maxRedirects) {
        throw new Error('The image URL redirects too often');
      }

      current = new URL(location, current).toString();
      continue;
    }

    if (!response.ok) {
      throw new Error(`The image could not be downloaded (${response.status})`);
    }

    const mimetype = response.headers.get('content-type')?.split(';')[0] ?? '';

    if (!mimetype.startsWith('image/')) {
      throw new Error(`The URL is not an image but ${mimetype || 'unknown'}`);
    }

    if (Number(response.headers.get('content-length') ?? 0) > maxBytes) {
      throw new Error('The image is too large');
    }

    const arrayBuffer = await response.arrayBuffer();

    if (arrayBuffer.byteLength > maxBytes) {
      throw new Error('The image is too large');
    }

    return { filename: filenameOf(current), mimetype, arrayBuffer };
  }
}
