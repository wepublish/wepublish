import { useMutation } from '@apollo/client/react';
import {
  type EditorialAgentFindingFragment,
  CreateEditorialAgentRuleDocument,
  EditorialAgentDocument,
  UpdateEditorialAgentRuleDocument,
} from '@wepublish/editor/api';
import {
  FormDrawer,
  FormDrawerPanel,
  useCreateForm,
  useEditForm,
  useQueryLoader,
  useRouteDrawer,
} from '@wepublish/form/editor';
import { CanUpdateEditorialAgent } from '@wepublish/permissions';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import {
  fromEditorialAgentRule,
  MAX_RULE_LENGTH,
  ruleOf,
} from './editorial-agent.schema';
import {
  editorialAgentNewRuleView,
  editorialAgentRuleRoutes,
  editorialAgentRuleView,
} from './editorial-agent.view';
import type { EditorialAgentReview } from './use-editorial-agent-review';

const writePermissions = [CanUpdateEditorialAgent.id];

type EditorialAgentRuleFromFindingFormProps = {
  finding: EditorialAgentFindingFragment;
  onCreated: (finding: EditorialAgentFindingFragment) => void;
};

export function EditorialAgentRuleFromFindingForm({
  finding,
  onCreated,
}: EditorialAgentRuleFromFindingFormProps) {
  const { t } = useTranslation();
  const [createRule] = useMutation(CreateEditorialAgentRuleDocument);
  const suggested =
    finding.quote ?
      t('editorialAgent.rule.prefillWithQuote', {
        message: finding.message,
        quote: finding.quote,
      })
    : t('editorialAgent.rule.prefill', { message: finding.message });
  const rule = useCreateForm(editorialAgentNewRuleView, {
    title: 'editorialAgent.rule.titleFromFinding',
    subtitle: 'editorialAgent.rule.fromFindingInfo',
    submitLabel: 'editorialAgent.rule.save',
    successToast: 'editorialAgent.rule.created',
    writePermissions,
    defaultValues: { text: suggested.slice(0, MAX_RULE_LENGTH) },
    save: async ({ text }) => {
      await createRule({ variables: { text, findingId: finding.id } });
      onCreated(finding);

      return null;
    },
  });

  return <FormDrawerPanel controller={rule} />;
}

type EditorialAgentRuleFromFindingDrawerProps = {
  review: Pick<EditorialAgentReview, 'ruleFinding' | 'closeRule' | 'resolve'>;
};

export function EditorialAgentRuleFromFindingDrawer({
  review: { ruleFinding, closeRule, resolve },
}: EditorialAgentRuleFromFindingDrawerProps) {
  const [last, setLast] = useState(ruleFinding);

  if (ruleFinding && ruleFinding !== last) {
    setLast(ruleFinding);
  }

  return (
    <FormDrawer
      open={ruleFinding !== null}
      onClose={closeRule}
      width="sm"
    >
      {last && (
        <EditorialAgentRuleFromFindingForm
          key={last.id}
          finding={last}
          onCreated={created => {
            resolve(created, true);
            closeRule();
          }}
        />
      )}
    </FormDrawer>
  );
}

export function EditorialAgentRuleCreateForm() {
  const [createRule] = useMutation(CreateEditorialAgentRuleDocument, {
    refetchQueries: [EditorialAgentDocument],
    awaitRefetchQueries: true,
  });
  const rule = useCreateForm(editorialAgentNewRuleView, {
    title: 'editorialAgent.rule.titleCreate',
    subtitle: 'editorialAgent.rule.createInfo',
    writePermissions,
    save: async ({ text }) => {
      await createRule({ variables: { text } });

      return undefined;
    },
  });

  return <FormDrawerPanel controller={rule} />;
}

type EditorialAgentRuleEditFormProps = {
  ruleId: string;
};

export function EditorialAgentRuleEditForm({
  ruleId,
}: EditorialAgentRuleEditFormProps) {
  const load = useQueryLoader(EditorialAgentDocument, {}, data =>
    fromEditorialAgentRule(ruleOf(data, ruleId))
  );
  const [updateRule] = useMutation(UpdateEditorialAgentRuleDocument, {
    refetchQueries: [EditorialAgentDocument],
    awaitRefetchQueries: true,
  });
  const rule = useEditForm(editorialAgentRuleView, {
    title: 'editorialAgent.rule.titleEdit',
    collab: false,
    writePermissions,
    load,
    save: ({ text, active }) =>
      updateRule({ variables: { id: ruleId, text, active } }),
  });

  return <FormDrawerPanel controller={rule} />;
}

export function EditorialAgentRuleDrawer() {
  const drawer = useRouteDrawer(editorialAgentRuleRoutes);

  return (
    <FormDrawer
      open={drawer.open}
      onClose={drawer.close}
      width="sm"
    >
      {drawer.mode === 'edit' && drawer.id !== undefined ?
        <EditorialAgentRuleEditForm
          key={drawer.id}
          ruleId={drawer.id}
        />
      : <EditorialAgentRuleCreateForm />}
    </FormDrawer>
  );
}
