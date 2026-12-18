import { Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { S3Disk } from '@nestjs/storage';
import { z } from 'zod';
import { JwksClientService } from '../authentication/jwks-client.service';
import { LinkCache, TenantLinkCache } from '../link-cache/link-cache';
import { MediaService } from '../media-service/media.service';
import { createStorageFetch } from '../storage/storage-fetch';

const tenantStorageSchema = z.object({
  accessKey: z.string().min(1),
  secretKey: z.string().min(1),
  uploadBucket: z.string().min(1),
  transformationBucket: z.string().min(1),
  publicHost: z.string().url(),
  fallbackUrl: z.string().url().optional(),
});

export type MediaTenantStorage = z.infer<typeof tenantStorageSchema>;

const tenantsSchema = z
  .record(tenantStorageSchema)
  .refine(tenants => Object.keys(tenants).length > 0, 'names no tenant');

export const parseMediaTenants = (json: string | undefined) => {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json ?? '');
  } catch {
    throw new Error('MEDIA_TENANTS must be a JSON map of tenant to storage');
  }

  const result = tenantsSchema.safeParse(parsed);
  if (!result.success) {
    const issues = result.error.issues.map(
      issue => `${issue.path.join('.') || 'MEDIA_TENANTS'} ${issue.message}`
    );
    throw new Error(`MEDIA_TENANTS is invalid: ${issues.join(', ')}`);
  }

  return result.data;
};

const apiURL = (template: string, tenant: string) =>
  template.replaceAll('{tenant}', tenant).replace(/\/+$/, '');

export type MediaTenant = {
  media: MediaService;
  links: TenantLinkCache;
  jwks: JwksClientService;
  publicHost: string;
  fallbackUrl?: string;
};

@Injectable()
export class MediaTenants {
  private readonly tenants = new Map<string, MediaTenant>();

  constructor(config: ConfigService, links: LinkCache) {
    const template = config.getOrThrow<string>('API_URL');
    if (!/^https?:\/\/[^/]/.test(apiURL(template, 'tenant'))) {
      throw new Error(
        'API_URL must be an http(s) URL, optionally with a {tenant} placeholder like http://{tenant}-api'
      );
    }

    const protocol = config.get('S3_SSL') ? 'https' : 'http';
    const shared = {
      endpoint: `${protocol}://${config.getOrThrow(
        'S3_ENDPOINT'
      )}:${config.getOrThrow('S3_PORT')}`,
      region: config.get('S3_REGION', 'us-east-1'),
      forcePathStyle: true,
      // One bounded dispatcher for every tenant's disks, so the socket cap
      // covers the whole R2 origin. See .claude/rules/gotchas-media.md.
      fetch: createStorageFetch(),
    };

    for (const [tenant, storage] of Object.entries(
      parseMediaTenants(config.get('MEDIA_TENANTS'))
    )) {
      const credentials = {
        accessKeyId: storage.accessKey,
        secretAccessKey: storage.secretKey,
      };
      const jwks = new JwksClientService({ apiUrl: apiURL(template, tenant) });
      const tenantLinks = links.forTenant(tenant);

      this.tenants.set(tenant, {
        media: new MediaService(
          new S3Disk({ ...shared, credentials, bucket: storage.uploadBucket }),
          new S3Disk({
            ...shared,
            credentials,
            bucket: storage.transformationBucket,
            publicUrl: storage.publicHost,
          }),
          jwks,
          tenantLinks
        ),
        links: tenantLinks,
        jwks,
        publicHost: storage.publicHost,
        fallbackUrl:
          storage.fallbackUrl ?? config.get<string>('MEDIA_FALLBACK_URL'),
      });
    }
  }

  get(tenant: string): MediaTenant {
    const found = this.tenants.get(tenant);
    if (!found) {
      throw new NotFoundException(`Unknown tenant ${tenant}`);
    }

    return found;
  }
}
