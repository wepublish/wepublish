import { mkdtempSync, writeFileSync } from 'node:fs';
import { createServer, Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createApp } from './server-app';

describe('editor server', () => {
  let server: Server;

  beforeAll(async () => {
    const browserDist = mkdtempSync(join(tmpdir(), 'editor-server-'));
    const indexPath = join(browserDist, 'index.html');

    writeFileSync(indexPath, '<html><head></head><body></body></html>');
    writeFileSync(join(browserDist, 'main.js'), 'console.log("bundle");');

    // Listen on the loopback address here: supertest would bind the app with
    // listen(0), and on macOS that can land on a port another process holds
    // on 127.0.0.1 (see gotchas.md).
    server = createServer(createApp(browserDist, indexPath));
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  });

  afterAll(() => new Promise<void>(resolve => server.close(() => resolve())));

  it('answers the health check', async () => {
    const response = await request(server).get('/health');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: 'ok' });
  });

  it('serves a built asset with an immutable cache header', async () => {
    const response = await request(server).get('/main.js');

    expect(response.status).toBe(200);
    expect(response.headers['cache-control']).toBe(
      'public, max-age=31536000, immutable'
    );
  });

  it('falls back to the index for client side routes', async () => {
    const response = await request(server).get('/articles/some-id');

    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toContain('text/html');
  });

  it.each([
    '/login',
    '/login/mcp/uid-1',
    '/LOGIN/mcp/uid-1',
    '/%6Cogin/mcp/uid-1',
    '/%4Cogin/mcp/uid-1',
    '/login/mcp/%',
    '/logout',
    '/%6Cogout',
  ])(
    'does not let another site frame %s, where people sign in and allow connections',
    async path => {
      const response = await request(server).get(path);

      expect(response.status).toBe(200);
      expect(response.headers['content-security-policy']).toBe(
        "frame-ancestors 'none'"
      );
    }
  );

  it.each(['/articles/login', '/logins', '/logouts', '/articles/%'])(
    'serves %s without the header for the login',
    async path => {
      const response = await request(server).get(path);

      expect(response.status).toBe(200);
      expect(response.headers).not.toHaveProperty('content-security-policy');
    }
  );

  describe('collaboration server url', () => {
    const original = {
      COLLAB_URL: process.env.COLLAB_URL,
      APP_NAME: process.env.APP_NAME,
    };

    const collabURLFor = async (collab: string, appName?: string) => {
      process.env.COLLAB_URL = collab;

      if (appName === undefined) {
        delete process.env.APP_NAME;
      } else {
        process.env.APP_NAME = appName;
      }

      const response = await request(server).get('/articles/some-id');
      const json = response.text.match(
        /<script[^>]*id="[^"]+"\s*>([\s\S]*?)<\/script>/
      )?.[1];

      return JSON.parse(json ?? '{}').collabURL;
    };

    afterEach(() => {
      for (const [key, value] of Object.entries(original)) {
        if (value === undefined) {
          delete process.env[key];
        } else {
          process.env[key] = value;
        }
      }
    });

    it('appends the tenant from APP_NAME to the base url', async () => {
      expect(await collabURLFor('wss://collab.example.org', 'Bajour')).toBe(
        'wss://collab.example.org/bajour'
      );
      expect(await collabURLFor('wss://collab.example.org/', 'bajour')).toBe(
        'wss://collab.example.org/bajour'
      );
    });

    it('keeps a url that already names the tenant', async () => {
      expect(
        await collabURLFor('wss://collab.example.org/bajour', 'bajour')
      ).toBe('wss://collab.example.org/bajour');
    });

    it('turns collaboration off without a usable tenant', async () => {
      expect(await collabURLFor('wss://collab.example.org')).toBeUndefined();
      expect(
        await collabURLFor('wss://collab.example.org', 'Bajour Basel')
      ).toBeUndefined();
    });
  });

  it('falls back to the index for a missing asset', async () => {
    const response = await request(server).get('/does-not-exist.js');

    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toContain('text/html');
  });
});
