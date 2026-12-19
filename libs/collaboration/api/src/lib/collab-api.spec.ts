import { CollabApi } from './collab-api';

describe('CollabApi', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('puts the tenant into the {tenant} placeholder of API_URL', () => {
    vi.stubEnv('API_URL', 'http://{tenant}-app-wepublish-api/');

    const api = new CollabApi();

    expect(api.url('bajour')).toBe('http://bajour-app-wepublish-api');
    expect(api.url('tsri-2')).toBe('http://tsri-2-app-wepublish-api');
  });

  it('uses the same API for every tenant without a placeholder', () => {
    vi.stubEnv('API_URL', 'http://localhost:4000');

    const api = new CollabApi();

    expect(api.url('local')).toBe('http://localhost:4000');
    expect(api.url('demo')).toBe('http://localhost:4000');
  });

  it.each([
    '',
    'Bajour',
    'a/b',
    'a.b',
    '-a',
    'a'.repeat(64),
    '%74est',
    'a@evil.com',
  ])('has no API for the tenant %s', tenant => {
    vi.stubEnv('API_URL', 'http://{tenant}-api');

    expect(new CollabApi().url(tenant)).toBeUndefined();
  });

  it.each([
    ['missing', undefined],
    ['empty', ''],
    ['not http', 'ftp://{tenant}-api'],
    ['not a URL', 'not a url'],
  ])('refuses to start when API_URL is %s', (_, value) => {
    if (value === undefined) {
      vi.stubEnv('API_URL', undefined);
    } else {
      vi.stubEnv('API_URL', value);
    }

    expect(() => new CollabApi()).toThrow(/API_URL/);
  });
});
