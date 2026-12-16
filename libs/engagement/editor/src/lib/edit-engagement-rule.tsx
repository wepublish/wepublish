import { useMutation } from '@apollo/client/react';
import {
  EngagementRuleDocument,
  UpdateEngagementRuleDocument,
} from '@wepublish/editor/api';
import { FormPage, useEditForm, useQueryLoader } from '@wepublish/form/editor';
import { CanUpdateEngagementRule } from '@wepublish/permissions';
import { createCheckedPermissionComponent } from '@wepublish/ui/editor';
import { useNavigate, useParams } from 'react-router-dom';
import { ENGAGEMENT_PATH } from './engagement-rule-list';
import { OverviewButton } from './engagement-rule-sections';
import { fromRuleValues, toRuleValues } from './engagement-rule.schema';
import {
  engagementRuleView,
  useEngagementRuleFields,
} from './engagement-rule.view';
import {
  engagementRuleToValues,
  toEngagementRuleInput,
} from './engagement-rule-values';

export const EngagementRuleEditForm = ({ ruleId }: { ruleId: string }) => {
  const navigate = useNavigate();
  const query = useQueryLoader(EngagementRuleDocument, { id: ruleId }, data =>
    fromRuleValues(engagementRuleToValues(data.engagementRule))
  );
  const [updateRule] = useMutation(UpdateEngagementRuleDocument);
  const rule = useEditForm(engagementRuleView, {
    title: 'engagement.edit.title',
    collab: { resource: 'engagementRule', id: ruleId },
    fields: useEngagementRuleFields(),
    headerActions: <OverviewButton />,
    load: async () => {
      try {
        return await query();
      } catch (error) {
        // An unknown or deleted rule: back to the list.
        navigate(ENGAGEMENT_PATH, { replace: true });

        throw error;
      }
    },
    save: values =>
      updateRule({
        variables: {
          input: { id: ruleId, ...toEngagementRuleInput(toRuleValues(values)) },
        },
      }),
  });

  return <FormPage controller={rule} />;
};

function EditEngagementRule() {
  const { id } = useParams();

  return (
    <EngagementRuleEditForm
      key={id}
      ruleId={id as string}
    />
  );
}

const CheckedPermissionComponent = createCheckedPermissionComponent([
  CanUpdateEngagementRule.id,
])(EditEngagementRule);
export { CheckedPermissionComponent as EditEngagementRule };
