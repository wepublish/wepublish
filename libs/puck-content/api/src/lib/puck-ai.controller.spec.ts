import { ConfigService } from '@nestjs/config';
import { puckHandler } from '@puckeditor/cloud-client';
import type { Request, Response } from 'express';

import { PuckAiController } from './puck-ai.controller';

vi.mock('@puckeditor/cloud-client', () => ({
  puckHandler: vi.fn(
    async () => new globalThis.Response(null, { status: 204 })
  ),
}));

describe('PuckAiController', () => {
  const config = {
    get: vi.fn((key: string, fallback?: string) =>
      key === 'PUCK_API_KEY' ? 'key' : fallback
    ),
  } as unknown as ConfigService;

  const request = {
    method: 'GET',
    protocol: 'http',
    originalUrl: '/api/puck/chat',
    headers: { authorization: 'Bearer token' },
    user: { roles: [] },
    get: () => 'localhost:4000',
  } as unknown as Request;

  const settings = {
    getSettings: vi.fn(async () => ({
      theme: { palette: { primary: { main: '#e91e63' } } },
      fonts: [{ name: 'Merriweather', weight: ['400'], style: ['normal'] }],
    })),
  };

  const tools = {
    toolsFor: vi.fn(() => ({ searchImages: { description: 'search' } })),
  };

  const controller = () =>
    new PuckAiController(config, settings as never, tools as never);

  const response = {
    status: vi.fn(),
    setHeader: vi.fn(),
    end: vi.fn(),
  } as unknown as Response;

  it('lets the AI design components with scripts, which the registry keeps', async () => {
    await controller().handleRoot(request, response);

    expect(puckHandler).toHaveBeenCalledWith(
      expect.any(globalThis.Request),
      expect.objectContaining({
        apiKey: 'key',
        ai: expect.objectContaining({
          designMode: expect.objectContaining({ allowed: true, scripts: true }),
        }),
      })
    );
    expect(response.status).toHaveBeenCalledWith(204);
    expect(response.end).toHaveBeenCalled();
  });

  it('tells the AI about the theme and fonts and gives it the tools of the user', async () => {
    await controller().handlePath(request, response);

    const [, options] = vi.mocked(puckHandler).mock.calls.at(-1) ?? [];

    expect(options?.ai?.context).toContain('#e91e63');
    expect(options?.ai?.context).toContain('Merriweather');
    expect(options?.ai?.designMode?.instructions).toContain('Merriweather');
    expect(options?.ai?.tools).toEqual({
      searchImages: { description: 'search' },
    });
    expect(tools.toolsFor).toHaveBeenCalledWith({ roles: [] });
  });
});
