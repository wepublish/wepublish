import { formView } from '@wepublish/form/editor';

import { mcpClientSchema } from './mcpClient.schema';

export const mcpClientRoutes = {
  list: '/mcp-clients',
  create: '/mcp-clients/create',
} as const;

export const mcpClientView = formView(mcpClientSchema, {
  sections: [{ fields: ['name', 'redirectUri', 'maxAccess'] }],
  serverErrors: [
    {
      // The API checks https, fragments and wildcards; see McpClientService.
      match: error =>
        error instanceof Error &&
        error.message.startsWith('Invalid redirect URI'),
      path: 'redirectUri',
      error: 'mcpClients.panels.invalidRedirectUri',
    },
  ],
});
