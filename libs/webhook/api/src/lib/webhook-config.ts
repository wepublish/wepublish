import { createHash } from 'crypto';
import type { WebhooksModuleOptions } from '@nestjs/webhooks';
import { isLoadTestAllowed } from '@wepublish/utils/api';
import { WEBHOOK_EVENT_TYPES } from './event-catalogue';

/**
 * The one timeout: how long a receiver has for one request, from resolving
 * its name to the last byte of its answer.
 */
export const WEBHOOK_TIMEOUT_MS = 15_000;

/** An endpoint without a success for this long is switched off. */
export const FAILING_ENDPOINT_DISABLED_AFTER = '5d';

/**
 * `@nestjs/webhooks` sends a message to the endpoints of the message's
 * tenant. We.Publish has no tenants inside an instance and uses the field
 * for one thing: endpoints that asked for personal data are created with
 * this tenant and get a message of their own, with the user's name and
 * email. Every other endpoint has no tenant and gets the thin message.
 */
export const PERSONAL_DATA_TENANT = 'personal';

export const tenantFor = (includePersonalData: boolean) =>
  includePersonalData ? PERSONAL_DATA_TENANT : null;

/**
 * `WEBHOOK_ALLOW_PRIVATE_TARGETS=true` lets http and private addresses
 * through, so tests and e2e can deliver to a local receiver. Refused
 * wherever something real could be reached: the same environments as load
 * tests, and never an environment that does not declare itself.
 */
export const privateTargetsAllowed = (
  env: Record<string, string | undefined> = process.env
): boolean =>
  env['WEBHOOK_ALLOW_PRIVATE_TARGETS'] === 'true' && isLoadTestAllowed(env);

/**
 * `WEBHOOK_STORAGE=memory` keeps endpoints, messages and deliveries in the
 * process instead of Postgres. For specs that boot the application without
 * a database; everything is lost on restart.
 */
export const inMemoryStorage = (
  env: Record<string, string | undefined> = process.env
): boolean => env['WEBHOOK_STORAGE'] === 'memory';

/**
 * Signing secrets are sealed with a key derived from `APP_SECRET_KEY`, the
 * key the integration credentials use. Without it they are stored as they
 * are; a key set later seals each secret at its next rotation.
 */
const encryptionKeys = (
  env: Record<string, string | undefined>
): string[] | undefined => {
  const appSecret = env['APP_SECRET_KEY'];

  return appSecret ?
      [
        createHash('sha256')
          .update(`webhook-signing-secrets:${appSecret}`)
          .digest('base64'),
      ]
    : undefined;
};

/** Read when the module starts, not when the file is loaded. */
export const webhooksOptions = (
  env: Record<string, string | undefined> = process.env
): WebhooksModuleOptions => {
  const keys = encryptionKeys(env);
  const allowPrivate = privateTargetsAllowed(env);

  return {
    eventTypes: WEBHOOK_EVENT_TYPES,
    // Sent once. Retries are this one setting away.
    retry: false,
    delivery: {
      timeout: WEBHOOK_TIMEOUT_MS,
      allowHttp: allowPrivate,
      allowPrivateNetworks: allowPrivate,
    },
    disableEndpointAfter: FAILING_ENDPOINT_DISABLED_AFTER,
    ...(keys ? { encryption: { keys } } : {}),
    allowInMemoryStorage: inMemoryStorage(env),
  };
};
