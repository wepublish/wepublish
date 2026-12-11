import { Module } from '@nestjs/common';
import { CollabAuthService } from './collab-auth.service';
import { CollabGateway } from './collab.gateway';
import { CollabRooms } from './collab-rooms.service';
import { CollabApi } from './collab-api';

@Module({
  providers: [CollabGateway, CollabAuthService, CollabRooms, CollabApi],
})
export class CollaborationModule {}
