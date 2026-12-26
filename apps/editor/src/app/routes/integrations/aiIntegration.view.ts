import { AiProviderType } from '@wepublish/editor/api';
import { formView } from '@wepublish/form/editor';

import { AiConnectionFields } from './aiConnectionFields';
import {
  aiProviderNames,
  aiSettingSchema,
  isV0,
  needsModel,
  takesUrl,
} from './aiIntegration.schema';
import { integrationPaths } from './integrationPaths';

const typeOptions = Object.values(AiProviderType).map(value => ({
  value,
  label: aiProviderNames[value],
}));

export const aiSettingView = formView(aiSettingSchema, {
  paths: integrationPaths('ai'),
  sections: [
    {
      fields: ['type', 'name'],
      component: AiConnectionFields,
      covers: ['apiKey', 'model', 'url', 'systemPrompt'],
    },
  ],
  fields: {
    type: { disabled: true, options: typeOptions, hidden: isV0 },
    name: { hidden: isV0 },
    model: {
      hidden: isV0,
      required: needsModel,
    },
    url: { hidden: values => !takesUrl(values) },
    systemPrompt: {
      hidden: values => !isV0(values),
      props: { minRows: 5 },
    },
  },
});
