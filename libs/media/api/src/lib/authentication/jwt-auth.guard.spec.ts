import { beforeAll, describe, expect, it } from 'vitest';
import {
  ExecutionContext,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { generateKeyPair, KeyLike, SignJWT } from 'jose';
import type { MediaTenants } from '../tenants/media-tenants';
import { JwtAuthGuard } from './jwt-auth.guard';

let keys: Record<string, { publicKey: KeyLike; privateKey: KeyLike }>;

beforeAll(async () => {
  Logger.overrideLogger(false);
  keys = {
    bajour: await generateKeyPair('EdDSA'),
    tsri: await generateKeyPair('EdDSA'),
  };
});

const guard = () =>
  new JwtAuthGuard({
    get: (tenant: string) => {
      if (!keys[tenant]) {
        throw new NotFoundException();
      }

      return { jwks: { getPublicKey: async () => keys[tenant].publicKey } };
    },
  } as unknown as MediaTenants);

const token = (signedBy: string) =>
  new SignJWT({ action: 'upload' })
    .setProtectedHeader({ alg: 'EdDSA' })
    .setSubject('image-1')
    .setIssuer('https://api-bajour.wepublish.cloud')
    .setAudience('wepublish-media-server')
    .setExpirationTime('5m')
    .sign(keys[signedBy].privateKey);

const upload = (tenant: string, bearer: string) =>
  ({
    switchToHttp: () => ({
      getRequest: () => ({
        method: 'POST',
        params: { tenant },
        query: { imageId: 'image-1' },
        headers: { authorization: `Bearer ${bearer}` },
      }),
    }),
  }) as unknown as ExecutionContext;

describe('JwtAuthGuard', () => {
  it("accepts a token signed with the tenant's key", async () => {
    await expect(
      guard().canActivate(upload('bajour', await token('bajour')))
    ).resolves.toBe(true);
  });

  it('refuses a token another tenant signed', async () => {
    await expect(
      guard().canActivate(upload('bajour', await token('tsri')))
    ).rejects.toThrow(UnauthorizedException);
  });

  it('knows no unknown tenant', async () => {
    await expect(
      guard().canActivate(upload('unknown', await token('bajour')))
    ).rejects.toThrow(NotFoundException);
  });
});
