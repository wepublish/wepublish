import { formView } from '@wepublish/form/editor';

import {
  editorialAgentNewRuleSchema,
  editorialAgentRuleSchema,
  editorialAgentSchema,
  editorialSubAgentSchema,
} from './editorial-agent.schema';
import { RestoreDefaultPrompt } from './restore-default-prompt';

export const editorialAgentRoutes = {
  list: '/editorial-agent',
  create: '/editorial-agent/create',
  edit: '/editorial-agent/edit/:id',
  settings: '/editorial-agent/settings',
} as const;

export const editorialAgentRuleRoutes = {
  list: '/editorial-agent/rules',
  create: '/editorial-agent/rules/create',
  edit: '/editorial-agent/rules/edit/:id',
} as const;

export const editorialAgentView = formView(editorialAgentSchema, {
  sections: [
    { fields: ['provider'] },
    {
      title: 'editorialAgent.promptSection',
      description: 'editorialAgent.promptSectionInfo',
      fields: ['prompt'],
      component: RestoreDefaultPrompt,
    },
  ],
  fields: {
    prompt: { props: { minRows: 10, maxRows: 28 } },
  },
});

export const editorialSubAgentView = formView(editorialSubAgentSchema, {
  paths: {
    list: editorialAgentRoutes.list,
    edit: id => `/editorial-agent/edit/${id}`,
  },
  sections: [
    { fields: ['name', 'description'] },
    {
      title: 'editorialAgent.subAgent.promptSection',
      description: 'editorialAgent.subAgent.promptSectionInfo',
      fields: ['prompt'],
      component: RestoreDefaultPrompt,
    },
    {
      title: 'editorialAgent.subAgent.behaviour',
      fields: [{ group: ['active', 'usePreviousPublications'] }],
    },
  ],
  fields: {
    prompt: { props: { minRows: 10, maxRows: 28 } },
  },
});

const ruleFields = {
  text: { props: { minRows: 4, maxRows: 14 } },
};

const rulePaths = {
  list: editorialAgentRuleRoutes.list,
  edit: (id: string) => `/editorial-agent/rules/edit/${id}`,
};

export const editorialAgentNewRuleView = formView(editorialAgentNewRuleSchema, {
  paths: rulePaths,
  sections: [{ fields: ['text'] }],
  fields: ruleFields,
});

export const editorialAgentRuleView = formView(editorialAgentRuleSchema, {
  paths: rulePaths,
  sections: [{ fields: ['text', 'active'] }],
  fields: ruleFields,
});
