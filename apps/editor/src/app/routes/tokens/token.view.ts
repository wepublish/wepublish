import {
  bindComponent,
  formView,
  MultiSelectField,
  uniqueConstraint,
} from '@wepublish/form/editor';

import { tokenSchema } from './token.schema';

export const tokenRoutes = {
  list: '/tokens',
  generate: '/tokens/generate',
} as const;

export const tokenView = formView(tokenSchema, {
  sections: [{ fields: ['name', 'roleIds'] }],
  fields: { roleIds: { component: bindComponent(MultiSelectField) } },
  serverErrors: [
    {
      match: uniqueConstraint('name'),
      path: 'name',
      error: 'tokenList.panels.nameTaken',
    },
  ],
});
