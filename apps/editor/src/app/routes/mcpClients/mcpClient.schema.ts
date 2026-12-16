import { z } from 'zod/v4';

export const mcpClientSchema = z.object({
  name: z.string().min(1).meta({ label: 'mcpClients.panels.name' }),
  redirectUri: z
    .url({
      protocol: /^https?$/,
      error: 'mcpClients.panels.invalidRedirectUri',
    })
    .meta({
      label: 'mcpClients.panels.redirectUri',
      helperText: 'mcpClients.panels.redirectUriHelp',
    }),
});
