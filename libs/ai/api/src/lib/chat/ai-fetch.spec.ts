import type { lookup as dnsLookup } from 'node:dns';

import { AiAddressError, createAiFetch } from './ai-fetch';

const internal = ((
  _host: string,
  _options: unknown,
  callback: (error: null, addresses: unknown[]) => void
) =>
  callback(null, [
    { address: '10.0.0.5', family: 4 },
  ])) as unknown as typeof dnsLookup;

describe('the fetch of the AI adapters', () => {
  afterEach(() => vi.unstubAllGlobals());

  it.each([
    'http://llm.example.com/v1/models',
    'https://127.0.0.1/v1/models',
    'https://[::1]:8443/v1/models',
    'https://redis:6379/models',
    'https://api.svc.cluster.local/models',
    'https://key:secret@llm.example.com/v1/models',
  ])('sends nothing to %s', async url => {
    const publicFetch = vi.fn();

    await expect(createAiFetch({ publicFetch })(url)).rejects.toBeInstanceOf(
      AiAddressError
    );
    expect(publicFetch).not.toHaveBeenCalled();
  });

  it('refuses a public name that leads into the internal network', async () => {
    await expect(
      createAiFetch({ lookup: internal })('https://llm.example.com/v1/models')
    ).rejects.toBeInstanceOf(AiAddressError);
  });

  it('reaches a compatible service, also on its own port, and follows no redirect', async () => {
    const publicFetch = vi.fn().mockResolvedValue(new Response('{}'));

    await createAiFetch({ publicFetch })(
      'https://llm.example.com:8443/v1/models',
      { method: 'GET', headers: { authorization: 'Bearer sk' } }
    );

    expect(publicFetch).toHaveBeenCalledWith(
      'https://llm.example.com:8443/v1/models',
      expect.objectContaining({
        method: 'GET',
        headers: { authorization: 'Bearer sk' },
        redirect: 'error',
        dispatcher: expect.anything(),
      })
    );
  });

  it.each([
    'https://api.openai.com/v1/models',
    'https://api.anthropic.com/v1/messages',
    'https://generativelanguage.googleapis.com/v1beta/models',
    'https://api.ai.wepublish.cloud/v1/models',
    'https://chat.wepublish.cloud/api/models',
  ])(
    'reaches the known service %s wherever its name leads inside our network',
    async url => {
      const plain = vi.fn().mockResolvedValue(new Response('{}'));
      vi.stubGlobal('fetch', plain);

      await createAiFetch({ lookup: internal })(url, { method: 'GET' });

      expect(plain).toHaveBeenCalledWith(url, {
        method: 'GET',
        redirect: 'error',
      });
    }
  );
});
