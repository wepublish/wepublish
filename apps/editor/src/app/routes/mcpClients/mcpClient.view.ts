import { bindComponent, formView } from '@wepublish/form/editor';

import { AccessField } from './accessField';
import { ApplicationPicker } from './applicationPicker';
import { mcpClientSchema } from './mcpClient.schema';
import { PrivacyField } from './privacyField';
import { RiskField } from './riskField';

export const mcpClientRoutes = {
  list: '/mcp-clients',
  create: '/mcp-clients/create',
} as const;

export const mcpClientView = formView(mcpClientSchema, {
  sections: [
    { component: ApplicationPicker },
    { fields: ['name', 'redirectUri'] },
    { fields: ['maxAccess', 'enforcePrivacyMode', 'acceptsRisks'] },
  ],
  fields: {
    maxAccess: {
      component: bindComponent(AccessField),
      onValueChange: (_access, { setValue }) => setValue('acceptsRisks', false),
    },
    enforcePrivacyMode: {
      component: bindComponent(PrivacyField),
      onValueChange: (_enforced, { setValue }) =>
        setValue('acceptsRisks', false),
    },
    acceptsRisks: { component: bindComponent(RiskField) },
  },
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
