import { BadRequestException } from '@nestjs/common';
import {
  createPublicLookup,
  isNotPublicAddressError,
  isPublicAddress,
  isPublicHost,
} from '@wepublish/utils/api';
import { lookup as dnsLookup } from 'node:dns';
import { Agent, fetch, Response } from 'undici';
import { ArrayBufferUpload } from '../media-adapter';

const MAX_REDIRECTS = 3;
const MAX_BYTES = 20 * 1024 * 1024;
const TIMEOUT_MS = 12_000;
const MAX_NAME_LENGTH = 100;

const NOT_PUBLIC =
  'This link does not lead to the public internet. Only images that everybody can open can be taken over.';
const NOT_HTTPS = 'Send a link to the image that starts with https://.';

const reasonAgainstUrl = (url: URL) => {
  if (url.protocol !== 'https:') {
    return NOT_HTTPS;
  }

  if (url.username || url.password) {
    return 'The link contains a user name or a password. Send one without.';
  }

  if (url.port) {
    return 'The link contains a port. Send one without.';
  }

  return isPublicHost(url.hostname) ? undefined : NOT_PUBLIC;
};

const TYPES = [
  {
    mimetype: 'image/jpeg',
    extension: 'jpg',
    is: (bytes: Buffer) => bytes.subarray(0, 3).toString('hex') === 'ffd8ff',
  },
  {
    mimetype: 'image/png',
    extension: 'png',
    is: (bytes: Buffer) =>
      bytes.subarray(0, 8).toString('hex') === '89504e470d0a1a0a',
  },
  {
    mimetype: 'image/gif',
    extension: 'gif',
    is: (bytes: Buffer) => /^GIF8[79]a$/.test(bytes.toString('latin1', 0, 6)),
  },
  {
    mimetype: 'image/webp',
    extension: 'webp',
    is: (bytes: Buffer) =>
      /^RIFF[\s\S]{4}WEBP$/.test(bytes.toString('latin1', 0, 12)),
  },
  {
    mimetype: 'image/avif',
    extension: 'avif',
    is: (bytes: Buffer) =>
      /^ftypavi[fs]$/.test(bytes.toString('latin1', 4, 12)),
  },
];

const nameOf = ({ pathname }: URL) => {
  const last = pathname.split('/').filter(Boolean).at(-1) ?? '';
  let name = last;

  try {
    name = decodeURIComponent(last);
  } catch {
    name = last;
  }

  return (
    name
      .replace(/\.\w{1,5}$/, '')
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u001f\u007f/\\"<>|:*?]+/g, ' ')
      .trim()
      .slice(0, MAX_NAME_LENGTH) || 'image'
  );
};

const bytesOf = async (response: Response, maxBytes: number) => {
  const tooLarge = () =>
    new BadRequestException(
      `The image is larger than ${Math.floor(maxBytes / 1024 / 1024)} MB. Send a smaller one.`
    );

  if (Number(response.headers.get('content-length')) > maxBytes) {
    throw tooLarge();
  }

  const chunks: Uint8Array[] = [];
  let size = 0;

  for await (const chunk of response.body ?? []) {
    size += chunk.byteLength;

    if (size > maxBytes) {
      throw tooLarge();
    }

    chunks.push(chunk);
  }

  return Buffer.concat(chunks);
};

type Options = {
  reasonAgainst?: (url: URL) => string | undefined;
  isPublicAddress?: (address: string) => boolean;
  lookup?: typeof dnsLookup;
  maxBytes?: number;
  timeoutMs?: number;
};

export const createPublicImageFetch = ({
  reasonAgainst = reasonAgainstUrl,
  isPublicAddress: isPublic = isPublicAddress,
  lookup = dnsLookup,
  maxBytes = MAX_BYTES,
  timeoutMs = TIMEOUT_MS,
}: Options = {}) => {
  const publicLookup = createPublicLookup(lookup, isPublic);

  return async (link: string): Promise<ArrayBufferUpload> => {
    const signal = AbortSignal.timeout(timeoutMs);
    const dispatcher = new Agent({ connect: { lookup: publicLookup } });
    let url = URL.parse(link.trim());

    try {
      for (let redirects = 0; redirects <= MAX_REDIRECTS; redirects++) {
        const reason = url ? reasonAgainst(url) : NOT_HTTPS;

        if (!url || reason) {
          throw new BadRequestException(reason);
        }

        const response = await fetch(url, {
          dispatcher,
          signal,
          redirect: 'manual',
          headers: {
            accept: 'image/avif,image/webp,image/*',
            'user-agent': 'Mozilla/5.0 (compatible; WePublish)',
          },
        });
        const location = response.headers.get('location');

        if (response.status >= 300 && response.status < 400 && location) {
          await response.body?.cancel();
          url = URL.parse(location, url);
          continue;
        }

        if (!response.ok) {
          throw new BadRequestException(
            `The server of the image answered with ${response.status}. Check the link.`
          );
        }

        const bytes = await bytesOf(response, maxBytes);
        const type = TYPES.find(({ is }) => is(bytes));

        if (!type) {
          throw new BadRequestException(
            'There is no image behind this link. It has to lead to the file itself, as JPEG, PNG, WebP, GIF or AVIF, not to a page that shows it.'
          );
        }

        return {
          filename: `${nameOf(url)}.${type.extension}`,
          mimetype: type.mimetype,
          arrayBuffer: bytes as unknown as ArrayBuffer,
        };
      }

      throw new BadRequestException(
        'This link is redirected too often. Send the link of the image itself.'
      );
    } catch (error) {
      if (error instanceof BadRequestException) {
        throw error;
      }

      throw new BadRequestException(
        isNotPublicAddressError(error) ? NOT_PUBLIC
        : signal.aborted ?
          'The server of the image takes too long to answer. Try again later or upload the image in the editor.'
        : 'The image could not be loaded. Check the link.'
      );
    } finally {
      dispatcher.destroy().catch(() => undefined);
    }
  };
};

export const fetchPublicImage = createPublicImageFetch();
