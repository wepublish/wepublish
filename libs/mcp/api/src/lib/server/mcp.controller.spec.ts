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

const call = async (
  body: ReadableStream | null,
  fetch = vi.fn(async (_: Request) => new Response(body))
) => {
  const controller = new McpController(
    config as never,
    { verifyAccessToken: async () => caller } as never,
    { handler: { fetch } } as never,
    { allow: async () => true } as never
  );
  const res = response();

  await controller.mcp(
    {
      method: 'POST',
      url: '/mcp',
      headers: { authorization: 'Bearer good', accept: 'application/json' },
      socket: {},
    } as unknown as NodeRequest,
    res as unknown as NodeResponse
  );

  return res;
};

describe('McpController', () => {
  it('keeps the token to itself', async () => {
    const fetch = vi.fn(async (_: Request) => new Response(null));

    await call(null, fetch);

    expect([...fetch.mock.calls[0][0].headers.keys()]).toEqual(['accept']);
  });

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
