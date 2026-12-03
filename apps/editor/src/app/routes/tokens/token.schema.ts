import type { CreateTokenMutationVariables } from '@wepublish/editor/api';
import type { FormOutput } from '@wepublish/form/editor';
import { z } from 'zod/v4';

export const tokenSchema = z.object({
  name: z.string().min(1).meta({ label: 'tokenList.panels.name' }),
  // The user roles whose permissions a request with this token gets.
  roleIds: z.array(z.string()).meta({
    label: 'tokenList.panels.roles',
    helperText: 'tokenList.panels.noRolesWarning',
  }),
});

export const toCreateTokenVariables = ({
  name,
  roleIds,
}: FormOutput<typeof tokenSchema>): CreateTokenMutationVariables => ({
  name,
  roleIDs: roleIds,
});
