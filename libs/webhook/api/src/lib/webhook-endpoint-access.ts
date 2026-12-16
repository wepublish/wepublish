import { Injectable } from '@nestjs/common';
import { PrismaClient, WebhookEndpointSettings } from '@prisma/client';
import { CanCreateApiToken, CanGetUser } from '@wepublish/permissions';
import {
  addPredefinedPermissions,
  permissionsOf,
} from '@wepublish/permissions/api';
import { isWebhookEventType, WEBHOOK_EVENTS } from './event-catalogue';

export const ACCESS_CACHE_MS = 60_000;

export type WebhookAccessVerdict =
  { allowed: true } | { allowed: false; reason: string };

type AccessEndpoint = Pick<
  WebhookEndpointSettings,
  'id' | 'createdById' | 'apiTokenId' | 'includePersonalData'
>;

const refused = (reason: string): WebhookAccessVerdict => ({
  allowed: false,
  reason,
});

/**
 * An endpoint receives what its creator may read, and no longer than that:
 * a webhook must not keep sending user data on behalf of someone who was
 * demoted, deactivated or deleted. For an endpoint registered with an API
 * key the key has to be good as well, by the rule calls made with the key
 * follow (`ApiTokenService.creatorCheck`, which this lib cannot import).
 */
@Injectable()
export class WebhookEndpointAccess {
  private cache = new Map<
    string,
    { verdict: WebhookAccessVerdict; until: number }
  >();

  constructor(private prisma: PrismaClient) {}

  async check(
    endpoint: AccessEndpoint,
    eventType: string
  ): Promise<WebhookAccessVerdict> {
    const key = `${endpoint.id}:${eventType}`;
    const cached = this.cache.get(key);

    if (cached && cached.until > Date.now()) {
      return cached.verdict;
    }

    const verdict = await this.decide(endpoint, eventType);
    this.cache.set(key, { verdict, until: Date.now() + ACCESS_CACHE_MS });

    return verdict;
  }

  forget(endpointId: string) {
    for (const key of this.cache.keys()) {
      if (key.startsWith(`${endpointId}:`)) {
        this.cache.delete(key);
      }
    }
  }

  private async decide(
    endpoint: AccessEndpoint,
    eventType: string
  ): Promise<WebhookAccessVerdict> {
    if (!isWebhookEventType(eventType)) {
      return refused(`The event type "${eventType}" is not known.`);
    }

    const needed = [
      WEBHOOK_EVENTS[eventType].permission,
      ...(endpoint.includePersonalData ? [CanGetUser] : []),
    ];

    let userId = endpoint.createdById;
    let scopes: string[] | null = null;

    if (endpoint.apiTokenId) {
      const apiToken = await this.prisma.apiToken.findUnique({
        where: { id: endpoint.apiTokenId },
        select: {
          createdById: true,
          scopes: true,
          revokedAt: true,
          expiresAt: true,
        },
      });

      if (!apiToken) {
        return refused('The API key that registered the endpoint was deleted.');
      }

      if (apiToken.revokedAt) {
        return refused('The API key that registered the endpoint was revoked.');
      }

      if (apiToken.expiresAt <= new Date()) {
        return refused('The API key that registered the endpoint has expired.');
      }

      userId = apiToken.createdById;
      scopes = apiToken.scopes;
    }

    const user =
      userId ?
        await this.prisma.user.findUnique({
          where: { id: userId },
          select: { active: true, roleIDs: true },
        })
      : null;

    if (!user) {
      return refused('The user who created the endpoint no longer exists.');
    }

    if (!user.active) {
      return refused('The user who created the endpoint is inactive.');
    }

    const roles = (
      await this.prisma.userRole.findMany({
        where: { id: { in: user.roleIDs } },
      })
    ).map(addPredefinedPermissions);
    const held = new Set(permissionsOf({ roles }));

    if (scopes && !held.has(CanCreateApiToken.id)) {
      return refused(
        `The user who created the API key may no longer create API keys (${CanCreateApiToken.id}).`
      );
    }

    const missing = needed.filter(
      ({ id }) => !held.has(id) || (scopes !== null && !scopes.includes(id))
    );

    if (missing.length) {
      return refused(
        `${scopes ? 'The API key that registered the endpoint' : 'The user who created the endpoint'} may no longer read this data (${missing
          .map(({ id }) => id)
          .join(', ')}).`
      );
    }

    return { allowed: true };
  }
}
