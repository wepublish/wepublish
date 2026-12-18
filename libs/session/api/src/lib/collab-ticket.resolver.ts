import {
  ForbiddenException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { PrismaClient } from '@prisma/client';
import {
  AuthSession,
  CurrentUser,
  requireUserSession,
} from '@wepublish/authentication/api';
import { MediaAdapter } from '@wepublish/image/api';
import {
  CanLoginEditor,
  COLLAB_ONLINE_ROOM,
  COLLAB_TENANT_PATTERN,
  COLLAB_TICKET_AUDIENCE,
  collabResourceOf,
  CollabResources,
} from '@wepublish/permissions';
import { hasPermission, Permissions } from '@wepublish/permissions/api';
import { JwtService } from './jwt.service';

const TICKET_MINUTES = 2;

@Resolver()
export class CollabTicketResolver {
  constructor(
    private jwtService: JwtService,
    private prisma: PrismaClient,
    private mediaAdapter: MediaAdapter
  ) {}

  @Permissions(CanLoginEditor)
  @Query(() => String, {
    description:
      'The key that encrypts what the editors in one room of the collaboration server send each other, so the server cannot read or change it.',
  })
  async collabRoomKey(
    @Args('room') room: string,
    @CurrentUser() session: AuthSession
  ) {
    if (room === COLLAB_ONLINE_ROOM) {
      throw new NotFoundException(`Unknown collaboration room ${room}`);
    }

    const { tenant } = this.authorize(room, session);

    return this.jwtService.deriveSecret(
      'wepublish-collab-room-key',
      `${tenant}/${room}`
    );
  }

  @Permissions(CanLoginEditor)
  @Mutation(() => String, {
    description:
      'Signs a ticket that lets the editor join one room of the collaboration server for two minutes.',
  })
  async createCollabTicket(
    @Args('room') room: string,
    @CurrentUser() session: AuthSession
  ) {
    const { user, tenant } = this.authorize(room, session);
    const image =
      user.userImageID ?
        await this.prisma.image.findUnique({ where: { id: user.userImageID } })
      : null;
    const imageURL =
      image ?
        await this.mediaAdapter.getImageURL(image, {
          width: '200',
          height: '200',
        })
      : null;

    return this.jwtService.generateScopedJWT({
      scope: 'collab',
      subject: user.id,
      audience: COLLAB_TICKET_AUDIENCE,
      expiresInMinutes: TICKET_MINUTES,
      claims: {
        tenant,
        room,
        name:
          [user.firstName, user.name].filter(Boolean).join(' ') || user.email,
        ...(imageURL ? { image: imageURL } : {}),
      },
    });
  }

  private authorize(room: string, session: AuthSession) {
    const { user, roles } = requireUserSession(session);
    const resource = collabResourceOf(room);
    const tenant = (process.env['APP_NAME'] ?? '').toLowerCase();

    if (!COLLAB_TENANT_PATTERN.test(tenant)) {
      throw new ServiceUnavailableException(
        'Collaboration needs APP_NAME to name this tenant'
      );
    }

    if (!resource && room !== COLLAB_ONLINE_ROOM) {
      throw new NotFoundException(`Unknown collaboration room ${room}`);
    }

    if (resource && !hasPermission(CollabResources[resource].write, roles)) {
      throw new ForbiddenException();
    }

    return { user, tenant };
  }
}
