import { deleteCookie, setCookie } from 'cookies-next';
import { gql } from 'graphql-tag';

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
    document.getElementById('settings')?.remove();
    delete (window as { PUBLIC_ENV?: unknown }).PUBLIC_ENV;
  });

  it('reads the runtime environment the website shell wrote into the page', async () => {
    (window as { PUBLIC_ENV?: unknown }).PUBLIC_ENV = {
      apiUrl: 'https://api.example.org',
      API_URL: 'https://api.example.org',
      COLLAB_URL: 'wss://collab.example.org',
      WEP_ONE_URL: 'https://one.example.org',
      APP_NAME: 'Medium',
      APP_ENVIRONMENT: 'staging',
      SENTRY_DSN: 'https://sentry.example.org/1',
      IMG_MIN_SIZE_TO_COMPRESS: '25',
      EDITOR_URL: 'https://editor.example.org',
    };

    const { getSettings } = await importSetup();

    expect(getSettings()).toEqual({
      apiURL: 'https://api.example.org',
      collabURL: 'wss://collab.example.org',
      wepOneURL: 'https://one.example.org',
      medium: 'medium',
      peerByDefault: false,
      imgMinSizeToCompress: 25,
      sentryDSN: 'https://sentry.example.org/1',
      appName: 'Medium',
      appEnvironment: 'staging',
      editorURL: 'https://editor.example.org',
    });
  });

  it('prefers the runtime environment over the settings the editor server rendered', async () => {
    (window as { PUBLIC_ENV?: unknown }).PUBLIC_ENV = {
      API_URL: 'https://api.example.org',
    };
    const remove = withSettingsElement({ apiURL: 'https://old.example.org' });

    const { getSettings } = await importSetup();

    expect(getSettings().apiURL).toBe('https://api.example.org');
    remove();
  });

  it('fills what the runtime environment leaves out with the editor defaults', async () => {
    (window as { PUBLIC_ENV?: unknown }).PUBLIC_ENV = {
      API_URL: 'https://api.example.org',
    };

    const { getSettings } = await importSetup();

    expect(getSettings()).toMatchObject({
      wepOneURL: 'https://one-admin.wepublish.cloud',
      medium: '',
      imgMinSizeToCompress: 10,
      sentryDSN: '',
      appName: '',
      appEnvironment: '',
    });
  });

  it('ignores a runtime environment without an API address', async () => {
    (window as { PUBLIC_ENV?: unknown }).PUBLIC_ENV = { API_URL: '' };
    const remove = withSettingsElement({ apiURL: 'https://api.example.org' });

    const { getSettings } = await importSetup();

    expect(getSettings().apiURL).toBe('https://api.example.org');
    remove();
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

    const { getSettings } = await importSetup();

    expect(getSettings().collabURL).toBe('ws://localhost:4300/local');
  });
});

describe('the editor api client', () => {
  const session = (token: string) =>
    JSON.stringify({
      __typename: 'SessionWithTokenWithoutUser',
      token,
      expiresAt: new Date('2030-01-01').toISOString(),
      createdAt: new Date('2026-01-01').toISOString(),
    });

  const fetchMock = vi.fn(
    async (_uri: string, _options: { headers: Record<string, string> }) =>
      new Response(JSON.stringify({ data: { me: null } }), {
        headers: { 'content-type': 'application/json' },
      })
  );

  const headersSent = async (headers?: Record<string, string>) => {
    const { getApiClientV2 } = await importSetup();

    await getApiClientV2().query({
      query: gql`
        query Me {
          me {
            id
          }
        }
      `,
      ...(headers && { context: { headers } }),
    });

    return fetchMock.mock.calls[0][1].headers;
  };

  beforeEach(() => vi.stubGlobal('fetch', fetchMock));

  afterEach(() => {
    vi.unstubAllGlobals();
    fetchMock.mockClear();
    deleteCookie('auth.editor-token');
    deleteCookie('auth.token');
    localStorage.clear();
  });

  it('keeps the editor session under its own storage key', async () => {
    const { EditorAuthTokenStorageKey } = await importSetup();

    expect(EditorAuthTokenStorageKey).toBe('auth.editor-token');
  });

  it('sends the editor session and asks for drafts', async () => {
    setCookie('auth.editor-token', session('editor-token'));

    expect(await headersSent()).toMatchObject({
      authorization: 'Bearer editor-token',
      preview: 'preview',
    });
  });

  it('never sends the website session of the same host', async () => {
    setCookie('auth.token', session('reader-token'));

    expect((await headersSent()).authorization).toBe('');
  });

  it('ignores a token the old editor left in localStorage', async () => {
    localStorage.setItem('sessionToken', 'old-token');

    expect((await headersSent()).authorization).toBe('');
  });

  it('lets a header set for one operation win', async () => {
    setCookie('auth.editor-token', session('editor-token'));

    expect(
      (await headersSent({ authorization: 'Bearer other-token' })).authorization
    ).toBe('Bearer other-token');
  });
});
