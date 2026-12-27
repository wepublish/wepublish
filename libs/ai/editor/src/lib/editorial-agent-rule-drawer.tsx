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

import { fromEditorialAgentRule, ruleOf } from './editorial-agent.schema';
import {
  editorialAgentNewRuleView,
  editorialAgentRuleFromFindingView,
  editorialAgentRuleRoutes,
  editorialAgentRuleView,
} from './editorial-agent.view';
import { RuleFromFindingContext } from './rule-from-finding';
import type {
  EditorialAgentReview,
  RuleFromFinding,
} from './use-editorial-agent-review';

const writePermissions = [CanUpdateEditorialAgent.id];

type EditorialAgentRuleFromFindingFormProps = {
  newRule: RuleFromFinding;
  onCreated: (finding: EditorialAgentFindingFragment) => void;
};

export function EditorialAgentRuleFromFindingForm({
  newRule,
  onCreated,
}: EditorialAgentRuleFromFindingFormProps) {
  const { finding } = newRule;
  const [createRule] = useMutation(CreateEditorialAgentRuleDocument);
  const rule = useCreateForm(editorialAgentRuleFromFindingView, {
    title: 'editorialAgent.rule.titleFromFinding',
    submitLabel: 'editorialAgent.rule.save',
    successToast: 'editorialAgent.rule.created',
    writePermissions,
    save: async ({ text }) => {
      await createRule({ variables: { text, findingId: finding.id } });
      onCreated(finding);

      return null;
    },
  });

  return (
    <RuleFromFindingContext.Provider value={newRule}>
      <FormDrawerPanel controller={rule} />
    </RuleFromFindingContext.Provider>
  );
}

type EditorialAgentRuleFromFindingDrawerProps = {
  review: Pick<EditorialAgentReview, 'newRule' | 'closeRule' | 'resolve'>;
};

export function EditorialAgentRuleFromFindingDrawer({
  review: { newRule, closeRule, resolve },
}: EditorialAgentRuleFromFindingDrawerProps) {
  const [last, setLast] = useState(newRule);

  if (newRule && newRule !== last) {
    setLast(newRule);
  }

  return (
    <FormDrawer
      open={newRule !== null}
      onClose={closeRule}
      width="sm"
    >
      {last && (
        <EditorialAgentRuleFromFindingForm
          key={last.finding.id}
          newRule={last}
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
