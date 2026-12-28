import { formView } from '@wepublish/form/editor';

import {
  editorialAgentNewRuleSchema,
  editorialAgentRuleSchema,
  editorialAgentSchema,
  editorialSubAgentSchema,
  houseRulesSchema,
} from './editorial-agent.schema';
import { RestoreDefaultPrompt } from './restore-default-prompt';
import { RuleDraftSection, RuleFindingSection } from './rule-from-finding';

export const editorialAgentRoutes = {
  list: '/editorial-assistant',
  create: '/editorial-assistant/create',
  edit: '/editorial-assistant/edit/:id',
  settings: '/editorial-assistant/settings',
} as const;

export const editorialAgentRuleRoutes = {
  list: '/editorial-assistant/rules',
  create: '/editorial-assistant/rules/create',
  edit: '/editorial-assistant/rules/edit/:id',
  settings: '/editorial-assistant/rules/settings',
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
    edit: id => `/editorial-assistant/edit/${id}`,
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
      fields: ['active'],
    },
  ],
  fields: {
    prompt: { props: { minRows: 10, maxRows: 28 } },
  },
});

export const houseRulesView = formView(houseRulesSchema, {
  sections: [
    { fields: ['provider'] },
    {
      title: 'editorialAgent.houseRules.promptSection',
      description: 'editorialAgent.houseRules.promptSectionInfo',
      fields: ['prompt'],
      component: RestoreDefaultPrompt,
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
  edit: (id: string) => `/editorial-assistant/rules/edit/${id}`,
};

export const editorialAgentNewRuleView = formView(editorialAgentNewRuleSchema, {
  paths: rulePaths,
  sections: [{ fields: ['text'] }],
  fields: ruleFields,
});

export const editorialAgentRuleFromFindingView = formView(
  editorialAgentNewRuleSchema,
  {
    paths: rulePaths,
    sections: [
      { component: RuleFindingSection },
      { fields: ['text'], component: RuleDraftSection },
    ],
    fields: ruleFields,
  }
);

export const editorialAgentRuleView = formView(editorialAgentRuleSchema, {
  paths: rulePaths,
  sections: [{ fields: ['text', 'active'] }],
  fields: ruleFields,
});
