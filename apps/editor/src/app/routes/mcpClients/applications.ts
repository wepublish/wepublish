import { getMedium } from '../../oneMessages/oneMessages.hooks';

const OPEN_WEB_UI_CALLBACK = /^\/oauth\/clients\/mcp:([^/]+)\/callback$/;

export type Application = {
  readonly name: string;
  readonly steps: string;
  readonly usProvider?: string;
  readonly redirectUri?: string;
  readonly hosts?: readonly string[];
  readonly anyPort?: boolean;
  readonly selfHosted?: { readonly path: string; readonly pattern: RegExp };
  readonly asksForEndpoints?: boolean;
};

export const APPLICATIONS: readonly Application[] = [
  {
    name: 'We.Publish We.Assist',
    steps: 'mcpClients.applications.weAssist',
    get redirectUri() {
      return `https://chat.wepublish.cloud/oauth/clients/mcp:wepublish-${getMedium() || 'local'}/callback`;
    },
    hosts: ['chat.wepublish.cloud'],
  },
  {
    name: 'ChatGPT',
    steps: 'mcpClients.applications.chatGpt',
    usProvider: 'OpenAI',
    redirectUri: 'https://chatgpt.com/connector_platform_oauth_redirect',
    hosts: ['chatgpt.com'],
  },
  {
    name: 'Claude',
    steps: 'mcpClients.applications.claude',
    usProvider: 'Anthropic',
    redirectUri: 'https://claude.ai/api/mcp/auth_callback',
    hosts: ['claude.ai', 'claude.com'],
  },
  {
    name: 'Microsoft 365 Copilot',
    steps: 'mcpClients.applications.copilot',
    usProvider: 'Microsoft',
    redirectUri: 'https://teams.microsoft.com/api/platform/v1.0/oAuthRedirect',
    asksForEndpoints: true,
  },
  {
    name: 'Gemini Enterprise',
    steps: 'mcpClients.applications.gemini',
    usProvider: 'Google',
    redirectUri: 'https://vertexaisearch.cloud.google.com/oauth-redirect',
    asksForEndpoints: true,
  },
  {
    name: 'Perplexity',
    steps: 'mcpClients.applications.perplexity',
    usProvider: 'Perplexity AI',
    redirectUri: 'https://www.perplexity.ai/rest/connections/oauth_callback',
    hosts: ['www.perplexity.ai', 'enterprise.perplexity.ai'],
  },
  {
    name: 'Open WebUI',
    steps: 'mcpClients.applications.openWebUi',
    selfHosted: {
      path: '/oauth/clients/mcp:wepublish/callback',
      pattern: OPEN_WEB_UI_CALLBACK,
    },
  },
  {
    name: 'n8n',
    steps: 'mcpClients.applications.n8n',
    selfHosted: {
      path: '/rest/oauth2-credential/callback',
      pattern: /^\/rest\/oauth2-credential\/callback$/,
    },
    hosts: ['oauth.n8n.cloud'],
    asksForEndpoints: true,
  },
  {
    name: 'VS Code',
    steps: 'mcpClients.applications.vsCode',
    usProvider: 'Microsoft',
    redirectUri: 'http://127.0.0.1:33418/',
    hosts: ['vscode.dev', 'insiders.vscode.dev'],
    anyPort: true,
  },
  {
    name: 'Cursor',
    steps: 'mcpClients.applications.cursor',
    usProvider: 'Anysphere',
    redirectUri: 'http://localhost:8787/callback',
    hosts: ['www.cursor.com', 'cursor.com'],
  },
  {
    name: 'Codex',
    steps: 'mcpClients.applications.codex',
    usProvider: 'OpenAI',
    redirectUri: 'http://127.0.0.1/callback',
    anyPort: true,
  },
  {
    name: 'Claude Code',
    steps: 'mcpClients.applications.claudeCode',
    usProvider: 'Anthropic',
    redirectUri: 'http://localhost/callback',
    anyPort: true,
  },
];

export const redirectUriOf = (
  { redirectUri, selfHosted }: Application,
  ownHost: string
) => redirectUri ?? `https://${ownHost}${selfHosted?.path ?? ''}`;

const withoutPort = (value: string) => {
  const url = URL.parse(value);

  if (url) {
    url.port = '';
  }

  return url?.href;
};

export const applicationOf = (redirectUri: string) => {
  const url = URL.parse(redirectUri);

  if (!url) {
    return undefined;
  }

  return (
    APPLICATIONS.find(application => application.redirectUri === url.href) ??
    APPLICATIONS.find(({ hosts }) => hosts?.includes(url.hostname)) ??
    APPLICATIONS.find(
      application =>
        application.selfHosted?.pattern.test(url.pathname) ||
        (application.anyPort &&
          withoutPort(url.href) === withoutPort(application.redirectUri ?? ''))
    )
  );
};

export const connectionIdOf = (redirectUri: string) =>
  URL.parse(redirectUri)?.pathname.match(OPEN_WEB_UI_CALLBACK)?.[1];
