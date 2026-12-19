import { Injectable } from '@nestjs/common';
import { COLLAB_TENANT_PATTERN } from '@wepublish/permissions';

const apiURL = (template: string, tenant: string) =>
  template.replaceAll('{tenant}', tenant).replace(/\/+$/, '');

const isHttpURL = (value: string) => {
  try {
    return ['http:', 'https:'].includes(new URL(value).protocol);
  } catch {
    return false;
  }
};

@Injectable()
export class CollabApi {
  private readonly template = process.env['API_URL'] ?? '';

  constructor() {
    if (!isHttpURL(apiURL(this.template, 'tenant'))) {
      throw new Error(
        'API_URL must be an http(s) URL, optionally with a {tenant} placeholder like http://{tenant}-api'
      );
    }
  }

  url(tenant: string) {
    return COLLAB_TENANT_PATTERN.test(tenant) ?
        apiURL(this.template, tenant)
      : undefined;
  }
}
