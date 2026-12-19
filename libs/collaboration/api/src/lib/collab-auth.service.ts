import { Injectable, Logger } from '@nestjs/common';
import {
  COLLAB_ONLINE_ROOM,
  COLLAB_TICKET_AUDIENCE,
  COLLAB_TICKET_EXPIRED,
  collabResourceOf,
} from '@wepublish/permissions';
import { IncomingHttpHeaders } from 'http';
import {
  createLocalJWKSet,
  errors,
  type JSONWebKeySet,
  jwtVerify,
  type JWTVerifyGetKey,
} from 'jose';
import { CloseCode, COLLAB_PROTOCOL } from './close-codes';
import { CollabApi } from './collab-api';

export type CollabIdentity = { id: string; name: string; image?: string };

export type CollabDenial = { ok: false; code: number };

export type CollabGrant = {
  ok: true;
  identity: CollabIdentity;
  expiresAt: Date;
};

export type CollabAdmission = CollabDenial | (CollabGrant & { room: string });

type KeySet = JWTVerifyGetKey | CollabDenial;

type KeyEntry = { set: Promise<KeySet>; fetchedAt: number; failed?: boolean };

const API_TIMEOUT = 10_000;
const KEYS_TTL = 10 * 60_000;
const KEYS_COOLDOWN = 30_000;
const KEYS_RETRY = 15_000;
const TICKET_MAX_AGE = 5 * 60;

const deny = (code: number): CollabDenial => ({ ok: false, code });

const isUnknownHost = (error: unknown) =>
  error instanceof Error &&
  (error.cause as { code?: string } | undefined)?.code === 'ENOTFOUND';

@Injectable()
export class CollabAuthService {
  private readonly logger = new Logger(CollabAuthService.name);
  private readonly keys = new Map<string, KeyEntry>();

  constructor(private readonly api: CollabApi) {}

  async admit(
    tenant: string,
    req: {
      url?: string;
      headers: IncomingHttpHeaders;
    }
  ): Promise<CollabAdmission> {
    if (!this.api.url(tenant)) {
      return deny(CloseCode.NotFound);
    }

    const room =
      new URL(req.url ?? '/', 'ws://collab').searchParams.get('room') ?? '';

    if (room !== COLLAB_ONLINE_ROOM && !collabResourceOf(room)) {
      return deny(CloseCode.NotFound);
    }

    const protocols = (req.headers['sec-websocket-protocol'] ?? '')
      .split(',')
      .map(protocol => protocol.trim());
    const [protocol, ticket] = protocols;

    if (protocols.length !== 2 || protocol !== COLLAB_PROTOCOL || !ticket) {
      return deny(CloseCode.NotFound);
    }

    const result = await this.verify(tenant, ticket, room);

    return result.ok ? { ...result, room } : result;
  }

  async verify(
    tenant: string,
    ticket: string,
    room: string,
    subject?: string
  ): Promise<CollabGrant | CollabDenial> {
    const apiURL = this.api.url(tenant);

    if (!apiURL) {
      return deny(CloseCode.NotFound);
    }

    const attempt = async (refresh: boolean) => {
      const keys = await this.keySet(tenant, apiURL, refresh);

      return typeof keys === 'function' ?
          jwtVerify(ticket, keys, {
            algorithms: ['EdDSA'],
            audience: COLLAB_TICKET_AUDIENCE,
            maxTokenAge: TICKET_MAX_AGE,
            clockTolerance: 30,
            requiredClaims: ['sub', 'exp', 'iat'],
          })
        : keys;
    };

    try {
      const verified = await attempt(false).catch(error =>
        error instanceof errors.JWKSNoMatchingKey ?
          attempt(true)
        : Promise.reject(error)
      );

      if (!('payload' in verified)) {
        return verified;
      }

      const { payload } = verified;

      if (
        payload['tenant'] !== tenant ||
        payload['room'] !== room ||
        typeof payload['name'] !== 'string' ||
        (subject !== undefined && payload.sub !== subject)
      ) {
        return deny(CloseCode.NotFound);
      }

      return {
        ok: true,
        identity: {
          id: payload.sub as string,
          name: payload['name'],
          ...(typeof payload['image'] === 'string' ?
            { image: payload['image'] }
          : {}),
        },
        expiresAt: new Date(
          Math.min(
            payload.exp as number,
            (payload.iat as number) + TICKET_MAX_AGE
          ) * 1000
        ),
      };
    } catch (error) {
      return deny(
        error instanceof errors.JWTExpired ?
          COLLAB_TICKET_EXPIRED
        : CloseCode.NotFound
      );
    }
  }

  private keySet(tenant: string, apiURL: string, refresh: boolean) {
    const cached = this.keys.get(tenant);

    const keep =
      cached?.failed ? KEYS_RETRY
      : refresh ? KEYS_COOLDOWN
      : KEYS_TTL;

    if (cached && Date.now() - cached.fetchedAt < keep) {
      return cached.set;
    }

    const entry: KeyEntry = {
      set: this.fetchKeys(tenant, apiURL),
      fetchedAt: Date.now(),
    };
    this.keys.set(tenant, entry);
    void entry.set.then(set => {
      if (typeof set === 'function' || this.keys.get(tenant) !== entry) {
        return;
      }

      if (set.code === CloseCode.InternalError) {
        entry.fetchedAt = Date.now();
        entry.failed = true;
      } else {
        this.keys.delete(tenant);
      }
    });

    return entry.set;
  }

  private async fetchKeys(tenant: string, apiURL: string): Promise<KeySet> {
    try {
      const res = await fetch(`${apiURL}/.well-known/jwks.json`, {
        redirect: 'error',
        signal: AbortSignal.timeout(API_TIMEOUT),
      });

      if (res.status === 404) {
        return deny(CloseCode.NotFound);
      }

      if (!res.ok) {
        this.logger.error(
          `[${tenant}] Key lookup failed with HTTP ${res.status}`
        );
        return deny(CloseCode.InternalError);
      }

      return createLocalJWKSet((await res.json()) as JSONWebKeySet);
    } catch (error) {
      if (isUnknownHost(error)) {
        return deny(CloseCode.NotFound);
      }

      this.logger.error(
        `[${tenant}] Key lookup failed: ${error instanceof Error ? error.message : 'unknown error'}`
      );
      return deny(CloseCode.InternalError);
    }
  }
}
