import { ConfigService } from '@nestjs/config';
import { GintoClient } from './ginto.client';

const config = (values: Record<string, string | undefined>) =>
  ({ get: (key: string) => values[key] }) as unknown as ConfigService;

const configured = config({ GINTO_API_KEY: 'secret' });

const answer = (body: unknown, status = 200) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));

const fetchMock = vi.fn();
const sent = (call = 0) => JSON.parse(fetchMock.mock.calls[call][1].body);

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('GintoClient', () => {
  it('is configured by its key', () => {
    expect(new GintoClient(configured).isConfigured()).toBe(true);
    expect(new GintoClient(config({})).isConfigured()).toBe(false);
  });

  it('loads one entry by its id with the bearer key from the live endpoint', async () => {
    fetchMock.mockReturnValueOnce(
      answer({ data: { entry: { entryId: 'e-1', name: 'Nuithonie' } } })
    );

    expect(await new GintoClient(configured).fetchEntry('e-1')).toEqual({
      entryId: 'e-1',
      name: 'Nuithonie',
    });

    const [url, init] = fetchMock.mock.calls[0];

    expect(url).toBe('https://api.ginto.guide/graphql');
    expect(init.method).toBe('POST');
    expect(init.headers).toEqual(
      expect.objectContaining({
        Authorization: 'Bearer secret',
        'Content-Type': 'application/json',
        Accept: 'application/graphql-response+json, application/json',
      })
    );
    expect(sent().variables).toEqual({ entryId: 'e-1' });
  });

  it('searches entries by text', async () => {
    fetchMock.mockReturnValueOnce(
      answer({
        data: {
          entriesBySearch: { nodes: [{ entryId: 'e-1', name: 'Nuithonie' }] },
        },
      })
    );

    expect(
      await new GintoClient(configured).searchEntries('Nuithonie', 20)
    ).toEqual([{ entryId: 'e-1', name: 'Nuithonie' }]);
    expect(sent().variables).toEqual({ query: 'Nuithonie', first: 20 });
  });

  it('asks for the rating labels with description(locale:), not name', async () => {
    fetchMock.mockReturnValueOnce(
      answer({ data: { availableDefaultRatings: [{ key: 'x' }] } })
    );

    expect(await new GintoClient(configured).fetchRatings()).toEqual([
      { key: 'x' },
    ]);
    expect(sent().query).toContain('description(locale: DE)');
    expect(sent().query).not.toContain('name(locale');
  });

  it('uses the configured endpoint', async () => {
    fetchMock.mockReturnValueOnce(answer({ data: { entry: null } }));

    await new GintoClient(
      config({
        GINTO_API_URL: 'https://api.dev.ginto.guide/graphql',
        GINTO_API_KEY: 'secret',
      })
    ).fetchEntry('e-1');

    expect(fetchMock.mock.calls[0][0]).toBe(
      'https://api.dev.ginto.guide/graphql'
    );
  });

  it('throws on an HTTP error', async () => {
    fetchMock.mockReturnValueOnce(answer({}, 401));

    await expect(new GintoClient(configured).fetchRatings()).rejects.toThrow(
      /401/
    );
  });

  it('throws on GraphQL errors instead of reading them as no data', async () => {
    fetchMock.mockReturnValueOnce(
      answer({
        errors: [
          {
            message:
              "Field 'name' doesn't exist on type 'DefaultAccessibilityRating'",
          },
        ],
      })
    );

    await expect(new GintoClient(configured).fetchRatings()).rejects.toThrow(
      /Field 'name' doesn't exist/
    );
  });

  it('refuses to call the API without a key', async () => {
    await expect(new GintoClient(config({})).fetchEntry('e-1')).rejects.toThrow(
      /GINTO_API_KEY/
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
