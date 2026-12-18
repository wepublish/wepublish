import { Controller, Get, Res } from '@nestjs/common';
import type { NodeResponse } from '@nestjs/platform-node';

@Controller()
export class HealthController {
  @Get('/health')
  async healthCheck(@Res() res: NodeResponse) {
    res.status(200).send({ status: 'ok' });
  }
}
