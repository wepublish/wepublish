import { useMutation, useQuery } from '@apollo/client/react';
import {
  CreateEngagementRuleDocument,
  EngagementRuleDocument,
} from '@wepublish/editor/api';
import { FormPage, useCreateForm } from '@wepublish/form/editor';
import { useTranslation } from 'react-i18next';
import { RuleOverview } from './engagement-rule-sections';
import { fromRuleValues, toRuleValues } from './engagement-rule.schema';
import {
  engagementRuleView,
  useEngagementRuleFields,
} from './engagement-rule.view';
import {
  EngagementRuleValues,
  copyEngagementRule,
  toEngagementRuleInput,
} from './engagement-rule-values';

function ReviewBody() {
  return <RuleOverview />;
}

/** Saving a new rule shows what it will do first, and creates it from there. */
export const EngagementRuleCreateForm = ({
  values,
}: {
  values: EngagementRuleValues;
}) => {
  const [createRule] = useMutation(CreateEngagementRuleDocument);
  const rule = useCreateForm(engagementRuleView, {
    title: 'engagement.create.title',
    fields: useEngagementRuleFields(),
    defaultValues: fromRuleValues(values),
    confirm: { title: 'engagement.create.title', body: ReviewBody },
    save: async ruleValues => {
      const { data } = await createRule({
        variables: { input: toEngagementRuleInput(toRuleValues(ruleValues)) },
      });

      return data?.createEngagementRule.id;
    },
  });

  return <FormPage controller={rule} />;
};

export const CopyRuleForm = ({ id }: { id: string }) => {
  const { t } = useTranslation();
  const { data } = useQuery(EngagementRuleDocument, {
    variables: { id },
    fetchPolicy: 'network-only',
  });

  if (!data) {
    return null;
  }

  return (
    <EngagementRuleCreateForm
      values={copyEngagementRule(data.engagementRule, t)}
    />
  );
};
