import type {
  CreateEditorialSubAgentMutationVariables,
  EditorialAgentProviderFragment,
  EditorialAgentQuery,
  EditorialAgentRuleFragment,
  EditorialAgentSettingsQuery,
  EditorialHouseRulesSettingsQuery,
  EditorialSubAgentFragment,
  UpdateEditorialAgentMutationVariables,
} from '@wepublish/editor/api';
import {
  formFields,
  type FormDefaultValues,
  type FormOutput,
} from '@wepublish/form/editor';
import { z } from 'zod/v4';

export const editorialAgentSchema = z.object({
  provider: formFields.entity<EditorialAgentProviderFragment>().nullish().meta({
    label: 'editorialAgent.provider',
    description: 'editorialAgent.providerInfo',
  }),
  prompt: formFields.textarea().min(1).meta({
    label: 'editorialAgent.prompt',
    description: 'editorialAgent.promptInfo',
  }),
});

export type EditorialAgentOutput = FormOutput<typeof editorialAgentSchema>;

export const fromEditorialAgent = ({
  editorialAgent,
  editorialAgentProviders,
}: EditorialAgentSettingsQuery): FormDefaultValues<
  typeof editorialAgentSchema
> => ({
  provider:
    editorialAgentProviders.find(
      ({ id }) => id === editorialAgent.providerId
    ) ?? null,
  prompt: editorialAgent.prompt,
});

export const toEditorialAgentVariables = ({
  provider,
  prompt,
}: EditorialAgentOutput): UpdateEditorialAgentMutationVariables => ({
  prompt,
  providerId: provider?.id ?? null,
});

export const houseRulesSchema = z.object({
  provider: formFields.entity<EditorialAgentProviderFragment>().nullish().meta({
    label: 'editorialAgent.houseRules.provider',
    description: 'editorialAgent.houseRules.providerInfo',
  }),
  prompt: formFields.textarea().min(1).meta({
    label: 'editorialAgent.houseRules.prompt',
    description: 'editorialAgent.houseRules.promptInfo',
  }),
});

export const fromHouseRules = ({
  editorialHouseRules: { prompt, providerId },
  editorialAgentProviders,
}: EditorialHouseRulesSettingsQuery): FormDefaultValues<
  typeof houseRulesSchema
> => ({
  provider: editorialAgentProviders.find(({ id }) => id === providerId) ?? null,
  prompt,
});

export const editorialSubAgentSchema = z.object({
  name: z.string().min(1).meta({ label: 'editorialAgent.subAgent.name' }),
  description: z.string().nullish().meta({
    label: 'editorialAgent.subAgent.description',
    description: 'editorialAgent.subAgent.descriptionInfo',
  }),
  prompt: formFields.textarea().min(1).meta({
    label: 'editorialAgent.subAgent.prompt',
    description: 'editorialAgent.subAgent.promptInfo',
  }),
  active: formFields.switch().default(true).meta({
    label: 'editorialAgent.subAgent.active',
    helperText: 'editorialAgent.subAgent.activeInfo',
  }),
});

export type EditorialSubAgentOutput = FormOutput<
  typeof editorialSubAgentSchema
>;

export const fromEditorialSubAgent = ({
  name,
  description,
  prompt,
  active,
}: EditorialSubAgentFragment): FormDefaultValues<
  typeof editorialSubAgentSchema
> => ({ name, description, prompt, active });

export const toEditorialSubAgentVariables = ({
  name,
  description,
  prompt,
  active,
}: EditorialSubAgentOutput): CreateEditorialSubAgentMutationVariables => ({
  name,
  description: description || null,
  prompt,
  active,
});

export function subAgentOf(
  { editorialAgent }: EditorialAgentQuery,
  id: string
): EditorialSubAgentFragment {
  const subAgent = editorialAgent.subAgents.find(
    candidate => candidate.id === id
  );

  if (!subAgent) {
    throw new Error(id);
  }

  return subAgent;
}

export const MAX_RULE_LENGTH = 1000;

const ruleText = formFields.textarea().min(1).max(MAX_RULE_LENGTH).meta({
  label: 'editorialAgent.rule.text',
  description: 'editorialAgent.rule.textInfo',
});

export const editorialAgentNewRuleSchema = z.object({ text: ruleText });

export const editorialAgentRuleSchema = z.object({
  text: ruleText,
  active: formFields.switch().default(true).meta({
    label: 'editorialAgent.rule.active',
    helperText: 'editorialAgent.rule.activeInfo',
  }),
});

export const fromEditorialAgentRule = ({
  text,
  active,
  proposed,
}: EditorialAgentRuleFragment): FormDefaultValues<
  typeof editorialAgentRuleSchema
> => ({ text, active: active || proposed });

export function ruleOf(
  { editorialAgent }: EditorialAgentQuery,
  id: string
): EditorialAgentRuleFragment {
  const rule = editorialAgent.rules.find(candidate => candidate.id === id);

  if (!rule) {
    throw new Error(id);
  }

  return rule;
}
