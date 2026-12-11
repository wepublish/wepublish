import { Injectable, Logger } from '@nestjs/common';
import {
  CanLoginEditor,
  CollabResource,
  CollabResources,
} from '@wepublish/permissions';
import { IncomingHttpHeaders } from 'http';
import { CloseCode, COLLAB_PROTOCOL } from './close-codes';
import { CollabApi } from './collab-api';

export type CollabIdentity = { id: string; name: string; image?: string };

export type CollabDenial = { ok: false; code: number };

export type CollabGrant = {
  ok: true;
  identity: CollabIdentity;
  expiresAt: Date | null;
};

export type CollabAdmission =
  | CollabDenial
  | (CollabGrant & { room: string; resource: CollabResource; token: string });

type SessionAnswer = {
  data?: {
    me?: {
      id: string;
      firstName?: string | null;
      name?: string | null;
      email: string;
      permissions: string[];
      image?: { xxsSquare?: string | null } | null;
    } | null;
    currentSession?: { expiresAt?: string | null } | null;
  } | null;
  errors?: { extensions?: { code?: string } }[];
};

const SESSION_QUERY = `query CollabSession {
  me {
    id firstName name email permissions
    image { xxsSquare: transformURL(input: { width: 200, height: 200 }) }
  }
  currentSession { expiresAt }
}`;

const ROOM_PATTERN = /^([a-zA-Z]+)(?::([\w-]{1,64}))?$/;
const AUTH_ERROR_CODES = new Set(['FORBIDDEN', 'UNAUTHENTICATED']);
const API_TIMEOUT = 10_000;

const deny = (code: number): CollabDenial => ({ ok: false, code });

const isUnknownHost = (error: unknown) =>
  error instanceof Error &&
  (error.cause as { code?: string } | undefined)?.code === 'ENOTFOUND';

@Injectable()
export class CollabAuthService {
  private readonly logger = new Logger(CollabAuthService.name);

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
    const resource = ROOM_PATTERN.exec(room)?.[1];

    if (!resource) {
      return deny(CloseCode.BadRequest);
    }

    if (!Object.hasOwn(CollabResources, resource)) {
      return deny(CloseCode.NotFound);
    }

    const protocols = (req.headers['sec-websocket-protocol'] ?? '')
      .split(',')
      .map(protocol => protocol.trim());
    const [protocol, token] = protocols;

    if (
      protocols.length !== 2 ||
      protocol !== COLLAB_PROTOCOL ||
      !token ||
      token.startsWith('wep_')
    ) {
      return deny(CloseCode.Unauthorized);
    }

    const result = await this.authorize(
      tenant,
      token,
      resource as CollabResource
    );

    return result.ok ?
        { ...result, room, resource: resource as CollabResource, token }
      : result;
  }

  async authorize(
    tenant: string,
    token: string,
    resource: CollabResource
  ): Promise<CollabGrant | CollabDenial> {
    const apiURL = this.api.url(tenant);

    if (!apiURL) {
      return deny(CloseCode.NotFound);
    }

    let answer: SessionAnswer;

    try {
      const res = await fetch(`${apiURL}/v1`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ query: SESSION_QUERY }),
        signal: AbortSignal.timeout(API_TIMEOUT),
      });

      if (res.status === 401) {
        return deny(CloseCode.Unauthorized);
      }

      if (res.status === 404) {
        return deny(CloseCode.NotFound);
      }

      if (!res.ok) {
        this.logger.error(
          `[${tenant}] Session lookup failed with HTTP ${res.status}`
        );
        return deny(CloseCode.InternalError);
      }

      answer = await res.json();
    } catch (error) {
      if (isUnknownHost(error)) {
        return deny(CloseCode.NotFound);
      }

      this.logger.error(
        `[${tenant}] Session lookup failed: ${error instanceof Error ? error.message : 'unknown error'}`
      );
      return deny(CloseCode.InternalError);
    }

    const me = answer.data?.me;

    if (!me) {
      const failed = answer.errors?.find(
        error => !AUTH_ERROR_CODES.has(error.extensions?.code ?? '')
      );

      if (failed) {
        this.logger.error(
          `[${tenant}] Session lookup failed with ${failed.extensions?.code ?? 'an unknown GraphQL error'}`
        );
        return deny(CloseCode.InternalError);
      }

      return deny(CloseCode.Unauthorized);
    }

    const granted = new Set(me.permissions);
    const required = [CanLoginEditor, ...CollabResources[resource].write];

    if (!required.every(permission => granted.has(permission.id))) {
      return deny(CloseCode.Forbidden);
    }

    const expiresAt = answer.data?.currentSession?.expiresAt;

    return {
      ok: true,
      identity: {
        id: me.id,
        name: [me.firstName, me.name].filter(Boolean).join(' ') || me.email,
        ...(me.image?.xxsSquare ? { image: me.image.xxsSquare } : {}),
      },
      expiresAt: expiresAt ? new Date(expiresAt) : null,
    };
  }
}
