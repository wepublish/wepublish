import { EventEmitter } from 'node:events';
import type { NodeRequest, NodeResponse } from '@nestjs/platform-node';
import { McpController } from './mcp.controller';

const config = {
  hostURL: 'https://api.example',
  resource: 'https://api.example/mcp',
  allowedOrigins: [],
  rateLimitPerMinute: 10,
};

const caller = {
  session: { user: { id: 'ada' } },
  scopes: ['mcp:read'],
  clientId: 'mcp_x',
  expiresAt: 0,
};

const response = () =>
  Object.assign(new EventEmitter(), {
    statusCode: 0,
    setHeader: vi.fn(),
    write: vi.fn(),
    end: vi.fn(),
    destroy: vi.fn(),
  });

const call = async (body: ReadableStream) => {
  const controller = new McpController(
    config as never,
    { verifyAccessToken: async () => caller } as never,
    { handler: { fetch: async () => new Response(body) } } as never,
    { allow: async () => true, usedUp: () => false } as never
  );
  const res = response();

  await controller.mcp(
    {
      method: 'POST',
      url: '/mcp',
      headers: { authorization: 'Bearer good' },
      socket: {},
    } as unknown as NodeRequest,
    res as unknown as NodeResponse
  );

  return res;
};

describe('McpController', () => {
  it('passes the answer on and ends it', async () => {
    const res = await call(
      new ReadableStream({
        start(controller) {
          controller.enqueue(new TextEncoder().encode('data'));
          controller.close();
        },
      })
    );

    expect(res.write).toHaveBeenCalledOnce();
    expect(res.end).toHaveBeenCalledOnce();
    expect(res.destroy).not.toHaveBeenCalled();
  });

  it('hangs up instead of throwing when the answer breaks off', async () => {
    const res = await call(
      new ReadableStream({
        pull(controller) {
          controller.error(new Error('aborted'));
        },
      })
    );

    expect(res.destroy).toHaveBeenCalledOnce();
    expect(res.end).not.toHaveBeenCalled();
  });
});
