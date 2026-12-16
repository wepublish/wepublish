import { bindComponent, formView } from '@wepublish/form/editor';

import { mergeFieldSchema } from './mergeField.schema';
import { MergeFieldExpressionField } from './mergeFieldExpressionField';

export const mergeFieldRoutes = {
  list: '/mergefields',
  create: '/mergefields/create',
  edit: '/mergefields/edit/:id',
} as const;

export const mergeFieldEditPath = (id: string) => `/mergefields/edit/${id}`;

const ExpressionInput = bindComponent(MergeFieldExpressionField);

export const mergeFieldView = formView(mergeFieldSchema, {
  paths: { list: mergeFieldRoutes.list, edit: mergeFieldEditPath },
  sections: [
    { fields: [['tag', 'label'], 'description'] },
    {
      title: 'mergeFields.form.valueSection',
      fields: ['expression', 'fallback'],
    },
  ],
  fields: {
    expression: { component: ExpressionInput },
  },
});
