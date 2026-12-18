import { describe, expect, it } from 'vitest';
import { NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { LinkCache } from '../link-cache/link-cache';
import { MediaTenants, parseMediaTenants } from './media-tenants';

const bajour = {
  accessKey: 'bajour-access',
  secretKey: 'bajour-secret',
  uploadBucket: 'media-bajour-uploaded',
  transformationBucket: 'media-bajour-transformed',
  publicHost: 'https://is-bajour.example',
};

const ENV = {
  S3_ENDPOINT: 's3.example',
  S3_PORT: '443',
  API_URL: 'http://{tenant}-app-wepublish-api',
  MEDIA_TENANTS: JSON.stringify({ bajour, tsri: { ...bajour } }),
};

const createTenants = (env: Record<string, string> = ENV) =>
  new MediaTenants(new ConfigService(env), {
    forTenant: (tenant: string) => ({ tenant }),
  } as unknown as LinkCache);

describe('parseMediaTenants', () => {
  it('reads the storage of every tenant', () => {
    expect(parseMediaTenants(JSON.stringify({ bajour }))).toEqual({ bajour });
  });

  it('refuses a missing map', () => {
    expect(() => parseMediaTenants(undefined)).toThrow(/MEDIA_TENANTS/);
  });

  it('refuses a map without tenants', () => {
    expect(() => parseMediaTenants('{}')).toThrow(/MEDIA_TENANTS/);
  });

  it('refuses a map that is not JSON', () => {
    expect(() => parseMediaTenants('bajour')).toThrow(/MEDIA_TENANTS/);
  });

  it('names the tenant whose storage is incomplete', () => {
    const incomplete = { ...bajour, secretKey: undefined };

    expect(() =>
      parseMediaTenants(JSON.stringify({ bajour: incomplete }))
    ).toThrow(/bajour\.secretKey/);
  });
});

describe('MediaTenants', () => {
  it('asks the API of the requested tenant for its keys', () => {
    expect(createTenants().get('tsri').jwks.getApiUrl()).toBe(
      'http://tsri-app-wepublish-api'
    );
  });

  it('redirects to the public host of the requested tenant', () => {
    expect(createTenants().get('bajour').publicHost).toBe(
      'https://is-bajour.example'
    );
  });

  it('sends media a tenant is missing to its own fallback only', () => {
    const tenants = createTenants({
      ...ENV,
      MEDIA_TENANTS: JSON.stringify({
        bajour,
        tsri: { ...bajour, fallbackUrl: 'https://media.example' },
      }),
    });

    expect(tenants.get('tsri').fallbackUrl).toBe('https://media.example');
    expect(tenants.get('bajour').fallbackUrl).toBeUndefined();
  });

  it('sends media a tenant is missing to MEDIA_FALLBACK_URL unless it has its own', () => {
    const tenants = createTenants({
      ...ENV,
      MEDIA_FALLBACK_URL: 'https://media.example/bajour',
      MEDIA_TENANTS: JSON.stringify({
        bajour,
        tsri: { ...bajour, fallbackUrl: 'https://media.example/tsri' },
      }),
    });

    expect(tenants.get('bajour').fallbackUrl).toBe(
      'https://media.example/bajour'
    );
    expect(tenants.get('tsri').fallbackUrl).toBe('https://media.example/tsri');
  });

  it('keeps the links of each tenant apart', () => {
    expect(createTenants().get('tsri').links).toEqual({ tenant: 'tsri' });
  });

  it('hands out the same tenant on every request', () => {
    const tenants = createTenants();

    expect(tenants.get('bajour')).toBe(tenants.get('bajour'));
  });

  it.each(['unknown', '__proto__', ''])(
    'knows no tenant called "%s"',
    tenant => {
      expect(() => createTenants().get(tenant)).toThrow(NotFoundException);
    }
  );

  it('refuses an API_URL that is not http(s)', () => {
    expect(() => createTenants({ ...ENV, API_URL: 'api' })).toThrow(/API_URL/);
  });
});
