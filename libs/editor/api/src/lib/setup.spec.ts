import { COLLAB_CO_EDITORS_HEADER } from '@wepublish/permissions';

const importSetup = async () => {
  vi.resetModules();

  return import('./setup');
};

const withSettingsElement = (settings: Record<string, unknown>) => {
  const script = document.createElement('script');
  script.type = 'application/json';
  script.id = 'settings';
  script.textContent = JSON.stringify(settings);
  document.body.append(script);

  return () => script.remove();
};

describe('getSettings', () => {
  const originalApiUrl = process.env.API_URL;
  const originalCollabUrl = process.env.COLLAB_URL;

  afterEach(() => {
    process.env.API_URL = originalApiUrl;
    process.env.COLLAB_URL = originalCollabUrl;
    vi.unstubAllEnvs();
    document.getElementById('settings')?.remove();
  });

  it('reads the settings the server rendered into the page', async () => {
    const remove = withSettingsElement({
      apiURL: 'https://api.example.org',
      wepOneURL: 'https://one.example.org',
    });

    const { getSettings } = await importSetup();

    expect(getSettings().apiURL).toBe('https://api.example.org');
    remove();
  });

  it('falls back to the API the dev server was started with', async () => {
    process.env.API_URL = 'http://localhost:4001';

    const { getSettings } = await importSetup();

    expect(getSettings().apiURL).toBe('http://localhost:4001');
  });

  it('falls back to the local API when nothing says otherwise', async () => {
    delete process.env.API_URL;

    const { getSettings } = await importSetup();

    expect(getSettings().apiURL).toBe('http://localhost:4000');
  });

  it('reads the collaboration server from the page', async () => {
    const remove = withSettingsElement({
      apiURL: 'https://api.example.org',
      collabURL: 'wss://collab.example.org',
    });

    const { getSettings } = await importSetup();

    expect(getSettings().collabURL).toBe('wss://collab.example.org');
    remove();
  });

  it('falls back to the collaboration server of the dev server', async () => {
    process.env.COLLAB_URL = 'ws://localhost:4301';

    const { getSettings } = await importSetup();

    expect(getSettings().collabURL).toBe('ws://localhost:4301');
  });

  it('falls back to the local collaboration server', async () => {
    delete process.env.COLLAB_URL;
    vi.stubEnv('APP_NAME', '');

    const { getSettings } = await importSetup();

    expect(getSettings().collabURL).toBe('ws://localhost:4300/local');
  });

  it('joins the local collaboration server as the tenant the API signs tickets for', async () => {
    delete process.env.COLLAB_URL;
    vi.stubEnv('APP_NAME', 'Bajour');

    const { getSettings } = await importSetup();

    expect(getSettings().collabURL).toBe('ws://localhost:4300/bajour');
  });
});

describe('withCoEditors', () => {
  const fetchMock = vi.fn(
    async () =>
      new Response(JSON.stringify({ data: { save: true } }), {
        headers: { 'content-type': 'application/json' },
      })
  );

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    fetchMock.mockClear();
  });

  const headersOf = (call: number) =>
    new Headers(
      (fetchMock.mock.calls[call] as unknown as [string, RequestInit])[1]
        .headers
    );

  it('names the co-editors on the mutations of a save, and only there', async () => {
    const { getApiClientV2, withCoEditors } = await importSetup();
    const { gql } = await import('@apollo/client');
    const client = getApiClientV2();

    await withCoEditors(['user-2', 'user-3'], () =>
      client.mutate({
        mutation: gql`
          mutation Save {
            save
          }
        `,
      })
    );
    await withCoEditors(['user-2'], () =>
      client.query({
        query: gql`
          query Read {
            save
          }
        `,
      })
    );
    await client.mutate({
      mutation: gql`
        mutation Later {
          save
        }
      `,
    });

    expect(headersOf(0).get(COLLAB_CO_EDITORS_HEADER)).toBe('user-2,user-3');
    expect(headersOf(0).get('authorization')).not.toBeNull();
    expect(headersOf(1).get(COLLAB_CO_EDITORS_HEADER)).toBeNull();
    expect(headersOf(2).get(COLLAB_CO_EDITORS_HEADER)).toBeNull();
  });

  it('names nobody when nobody edited along', async () => {
    const { getApiClientV2, withCoEditors } = await importSetup();
    const { gql } = await import('@apollo/client');

    await withCoEditors([], () =>
      getApiClientV2().mutate({
        mutation: gql`
          mutation Save {
            save
          }
        `,
      })
    );

    expect(headersOf(0).get(COLLAB_CO_EDITORS_HEADER)).toBeNull();
  });
});
