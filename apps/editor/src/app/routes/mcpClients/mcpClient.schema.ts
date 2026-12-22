import { McpAccess } from '@wepublish/editor/api';
import type { FormValues } from '@wepublish/form/editor';
import { z } from 'zod/v4';

const accessLevels = [
  McpAccess.Read,
  McpAccess.Write,
  McpAccess.Dangerous,
] as const;

export const mcpClientSchema = z.object({
  name: z.string().trim().min(1).meta({ label: 'mcpClients.panels.name' }),
  redirectUri: z
    .url({
      protocol: /^https?$/,
      error: 'mcpClients.panels.invalidRedirectUri',
    })
    .meta({
      label: 'mcpClients.panels.redirectUri',
      helperText: 'mcpClients.panels.redirectUriHelp',
    }),
  maxAccess: z.enum(accessLevels).default(McpAccess.Read).meta({
    label: 'mcpClients.panels.maxAccess',
    helperText: 'mcpClients.panels.maxAccessHelp',
    optionLabelPrefix: 'mcpClients.access.',
  }),
  enforcePrivacyMode: z.boolean().default(true).meta({
    label: 'mcpClients.privacy.enforce',
    helperText: 'mcpClients.privacy.help',
  }),
  acceptsRisks: z
    .boolean()
    .refine(accepted => accepted, { error: 'mcpClients.risks.acceptFirst' })
    .meta({ label: 'mcpClients.risks.accept' }),
});

export type McpClientFormValues = FormValues<typeof mcpClientSchema>;
