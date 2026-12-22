import {
  applicationOf,
  APPLICATIONS,
  connectionIdOf,
  redirectUriOf,
} from './applications';

const address = 'https://ai.example.test';

describe('applications', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('offers We.Assist first, under the connection ID of this medium', () => {
    vi.stubEnv('APP_NAME', 'Bajour');

    const [weAssist] = APPLICATIONS;
    const redirectUri = redirectUriOf(weAssist, 'ai.example.test');

    expect(weAssist.name).toBe('We.Publish We.Assist');
    expect(redirectUri).toBe(
      'https://chat.wepublish.cloud/oauth/clients/mcp:wepublish-bajour/callback'
    );
    expect(connectionIdOf(redirectUri)).toBe('wepublish-bajour');
  });

  it('gives an instance without APP_NAME a connection ID as well', () => {
    vi.stubEnv('APP_NAME', '');

    expect(connectionIdOf(redirectUriOf(APPLICATIONS[0], ''))).toBe(
      'wepublish-local'
    );
  });

  it('names the provider of every application that is not European', () => {
    expect(
      APPLICATIONS.filter(({ usProvider }) => usProvider).map(
        ({ name, usProvider }) => `${name}: ${usProvider}`
      )
    ).toEqual([
      'ChatGPT: OpenAI',
      'Claude: Anthropic',
      'Microsoft 365 Copilot: Microsoft',
      'Gemini Enterprise: Google',
      'Perplexity: Perplexity AI',
      'VS Code: Microsoft',
      'Cursor: Anysphere',
      'Codex: OpenAI',
      'Claude Code: Anthropic',
    ]);
  });

  it('knows a connection ID only for Open WebUI', () => {
    expect(
      connectionIdOf(`${address}/oauth/clients/mcp:redaktion/callback`)
    ).toBe('redaktion');
    expect(connectionIdOf(`${address}/callback`)).toBeUndefined();
    expect(connectionIdOf('')).toBeUndefined();
  });

  it('finds every application again by the redirect URI it was filled in with', () => {
    for (const application of APPLICATIONS) {
      const redirectUri = redirectUriOf(application, 'ai.example.test');

      expect(URL.canParse(redirectUri)).toBe(true);
      expect(applicationOf(redirectUri)?.name).toBe(application.name);
    }
  });

  it('recognises a self-hosted application whatever ID it was given', () => {
    expect(
      applicationOf(`${address}/oauth/clients/mcp:redaktion/callback`)?.name
    ).toBe('Open WebUI');
  });

  it.each([
    [
      'Perplexity',
      'https://enterprise.perplexity.ai/rest/connections/oauth_callback',
    ],
    ['VS Code', 'https://vscode.dev/redirect'],
    ['Cursor', 'https://www.cursor.com/agents/mcp/oauth/callback'],
    ['ChatGPT', 'https://chatgpt.com/connector/oauth/abc'],
    ['Claude', 'https://claude.com/api/mcp/auth_callback'],
    ['n8n', 'https://oauth.n8n.cloud/oauth2/callback'],
    [
      'We.Publish We.Assist',
      'https://chat.wepublish.cloud/oauth/clients/mcp:wepublish-other/callback',
    ],
  ])('recognises %s by another address of its own', (name, redirectUri) => {
    expect(applicationOf(redirectUri)?.name).toBe(name);
  });

  it('recognises a desktop application on another port', () => {
    expect(applicationOf('http://127.0.0.1:5555/callback')?.name).toBe('Codex');
    expect(applicationOf('http://localhost:8080/callback')?.name).toBe(
      'Claude Code'
    );
  });

  it('knows nothing about other addresses', () => {
    expect(applicationOf(`${address}/callback`)).toBeUndefined();
    expect(
      applicationOf('https://chatgpt.com.example.test/connector')
    ).toBeUndefined();
    expect(
      applicationOf('https://example.test/chatgpt.com/connector')
    ).toBeUndefined();
    expect(applicationOf('claude')).toBeUndefined();
  });
});
