import './instrument';
import { Logger } from '@nestjs/common';
import { bootstrap } from './bootstrap';

bootstrap().then(({ port }) => {
  Logger.log(`Collaboration server is running on: http://localhost:${port}`);
});
