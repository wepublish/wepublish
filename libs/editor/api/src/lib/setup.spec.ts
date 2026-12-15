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
