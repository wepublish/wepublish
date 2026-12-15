import { generateKeyPairSync } from 'crypto';
import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { importSPKI, jwtVerify } from 'jose';
import { PERMISSIONS_METADATA_KEY } from '@wepublish/permissions/api';
import {
  CanLoginEditor,
  COLLAB_ONLINE_ROOM,
  COLLAB_TICKET_AUDIENCE,
} from '@wepublish/permissions';
import { CollabTicketResolver } from './collab-ticket.resolver';
import { JwtService } from './jwt.service';

const { publicKey, privateKey } = generateKeyPairSync('ed25519', {
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});

const editor = (permissionIDs: string[], user: Record<string, unknown> = {}) =>
  ({
    type: 'user',
    user: {
      id: 'user-1',
      firstName: 'Ada',
      name: 'Lovelace',
      email: 'ada@example.com',
      userImageID: null,
      ...user,
    },
    roles: [{ id: 'editor', permissionIDs }],
  }) as never;

describe('CollabTicketResolver', () => {
  const jwt = new JwtService(
    privateKey as string,
    publicKey as string,
    'https://api.example.com',
    'https://www.example.com'
  );
  const prisma = { image: { findUnique: vi.fn() } };
  const media = { getImageURL: vi.fn() };
  const resolver = new CollabTicketResolver(
    jwt,
    prisma as never,
    media as never
  );

  const verify = async (ticket: string) =>
    (
      await jwtVerify(ticket, await importSPKI(publicKey as string, 'EdDSA'), {
        audience: COLLAB_TICKET_AUDIENCE,
      })
    ).payload;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('APP_NAME', 'Bajour');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('requires an editor login', () => {
    expect(
      Reflect.getMetadata(
        PERMISSIONS_METADATA_KEY,
        CollabTicketResolver.prototype.createCollabTicket
      )
    ).toEqual([CanLoginEditor]);
  });

  it('signs a short ticket for the room with the editor as its subject', async () => {
    const before = Math.floor(Date.now() / 1000);
    const ticket = await resolver.createCollabTicket(
      'tag:abc',
      editor(['CAN_LOGIN_EDITOR', 'CAN_UPDATE_TAG'])
    );
    const payload = await verify(ticket);

    expect(payload).toMatchObject({
      sub: 'user-1',
      aud: COLLAB_TICKET_AUDIENCE,
      room: 'tag:abc',
      name: 'Ada Lovelace',
      tenant: 'bajour',
    });
    expect(payload['image']).toBeUndefined();
    expect(payload.exp).toBeLessThanOrEqual(before + 2 * 60 + 1);
  });

  it.each(['', 'not a slug'])(
    'signs no ticket while the API does not know its tenant (APP_NAME %j)',
    async appName => {
      vi.stubEnv('APP_NAME', appName);

      await expect(
        resolver.createCollabTicket(
          'tag:abc',
          editor(['CAN_LOGIN_EDITOR', 'CAN_UPDATE_TAG'])
        )
      ).rejects.toThrow('APP_NAME');
    }
  );

  it('cannot be used as a website or API token', async () => {
    const ticket = await resolver.createCollabTicket(
      'tag:abc',
      editor(['CAN_LOGIN_EDITOR', 'CAN_UPDATE_TAG'])
    );

    await expect(jwt.verifyJWT(ticket)).rejects.toThrow();
    expect(await jwt.verifyScopedJWT(ticket, 'collab')).toBe(false);
  });

  it('carries the small square profile picture', async () => {
    const image = { id: 'img-1' };
    prisma.image.findUnique.mockResolvedValue(image);
    media.getImageURL.mockResolvedValue('https://media.test/ada.webp');

    const ticket = await resolver.createCollabTicket(
      'tag:abc',
      editor(['CAN_LOGIN_EDITOR', 'CAN_UPDATE_TAG'], { userImageID: 'img-1' })
    );

    expect((await verify(ticket))['image']).toBe('https://media.test/ada.webp');
    expect(prisma.image.findUnique).toHaveBeenCalledWith({
      where: { id: 'img-1' },
    });
    expect(media.getImageURL).toHaveBeenCalledWith(image, {
      width: '200',
      height: '200',
    });
  });

  it('falls back to the email when the editor has no name', async () => {
    const ticket = await resolver.createCollabTicket(
      'tag:abc',
      editor(['CAN_LOGIN_EDITOR', 'CAN_UPDATE_TAG'], {
        firstName: null,
        name: '',
      })
    );

    expect((await verify(ticket))['name']).toBe('ada@example.com');
  });

  it('lets anyone who may use the editor be seen online', async () => {
    const ticket = await resolver.createCollabTicket(
      COLLAB_ONLINE_ROOM,
      editor(['CAN_LOGIN_EDITOR'])
    );

    expect((await verify(ticket))['room']).toBe(COLLAB_ONLINE_ROOM);
  });

  it('refuses a room the editor may not write to', async () => {
    await expect(
      resolver.createCollabTicket('tag:abc', editor(['CAN_LOGIN_EDITOR']))
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it.each(['nope:abc', 'tag:a/b', ''])('refuses the room %j', async room => {
    await expect(
      resolver.createCollabTicket(
        room,
        editor(['CAN_LOGIN_EDITOR', 'CAN_UPDATE_TAG'])
      )
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('refuses API keys, which have no user', async () => {
    await expect(
      resolver.createCollabTicket('tag:abc', {
        type: 'apiToken',
        permissions: ['CAN_LOGIN_EDITOR', 'CAN_UPDATE_TAG'],
      } as never)
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});
