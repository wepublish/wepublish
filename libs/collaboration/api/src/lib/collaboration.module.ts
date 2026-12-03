import { Module } from '@nestjs/common';
import { CollabAuthService } from './collab-auth.service';
import { CollabGateway } from './collab.gateway';
import { CollabRooms } from './collab-rooms.service';

@Module({
  providers: [CollabGateway, CollabAuthService, CollabRooms],
})
export class CollaborationModule {}
