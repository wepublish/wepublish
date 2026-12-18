import { useApolloClient, useMutation, useQuery } from '@apollo/client/react';
import styled from '@emotion/styled';
import {
  type DeactivationFragment,
  type FullMemberPlanFragment,
  type FullPaymentMethodFragment,
  CreateSubscriptionDocument,
  Currency,
  MemberPlanListDocument,
  PaymentMethodListDocument,
  PaymentPeriodicity,
  PrintIssueChoicesDocument,
  SubscriptionCreationMailDocument,
  SubscriptionDocument,
  UpdateSubscriptionDocument,
  UserDocument,
} from '@wepublish/editor/api';
import {
  type ControllerOptions,
  type FormDefaultValues,
  type FormPaths,
  cancelSave,
  entityProps,
  FormPage,
  useCreateForm,
  useEditForm,
  useQueryLoader,
} from '@wepublish/form/editor';
import {
  CanCancelSubscription,
  CanCreateSubscription,
  CanGetSubscription,
  CanGetSubscriptions,
} from '@wepublish/permissions';
import {
  enqueueSnackbar,
  getMonthlyEquivalentRange,
  Link,
  PermissionControl,
  skipMailFor,
  useActionMailQuestion,
  useFeature,
} from '@wepublish/ui/editor';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MdOpenInNew } from 'react-icons/md';
import { useParams, useSearchParams } from 'react-router-dom';

import {
  type FirstPrintIssueOption,
  type LoadedSubscription,
  dayText,
  firstPrintIssueOption,
  fromSubscription,
  planMonthlyAmountOf,
  propertiesOf,
  subscriptionSchema,
  toCreateSubscriptionVariables,
  toUpdateSubscriptionVariables,
  withoutMemberPlan,
} from './subscription.schema';
import {
  subscriptionEditPath,
  subscriptionListPath,
  subscriptionView,
} from './subscription.view';
import { periodicityForPlan } from './subscription-periodicity';
import { SubscriptionActions } from './subscriptionActions';
import { SubscriptionContext } from './subscriptionContext';

const permissions = [
  CanGetSubscription.id,
  CanGetSubscriptions.id,
  CanCreateSubscription.id,
  CanCancelSubscription.id,
];

const writePermissions = [CanCreateSubscription.id];

const noMemberPlans: FullMemberPlanFragment[] = [];

const noPaymentMethods: FullPaymentMethodFragment[] = [];

const noPrintIssues: FirstPrintIssueOption[] = [];

const ExternalLinkIcon = styled(MdOpenInNew)`
  margin-left: ${({ theme }) => theme.spacing(0.5)};
  vertical-align: middle;
`;

type SubscriptionFields = NonNullable<
  ControllerOptions<typeof subscriptionSchema>['fields']
>;

function OpenInNewTab({ to, label }: { to: string; label: string }) {
  return (
    <Link
      to={to}
      target="_blank"
    >
      {label}
      <ExternalLinkIcon />
    </Link>
  );
}

const pathsBackTo = (list: string): FormPaths => ({
  list,
  edit: subscriptionEditPath,
});

const closePathFor = (userId: string | null) =>
  userId ? `/users/edit/${userId}` : subscriptionListPath;

const amountText = (cents: number) => (cents / 100).toFixed(2);

const deactivatedBefore = (
  deactivation: DeactivationFragment | null,
  moment: number
) => deactivation !== null && new Date(deactivation.date).getTime() < moment;

const reasonKey = (reason: string) =>
  `userSubscriptionEdit.deactivation.reason${reason.charAt(0).toUpperCase()}${reason.slice(1)}`;

function useSubscriptionFields(isNew: boolean): SubscriptionFields {
  const { t } = useTranslation();
  const printExport = useFeature('print-export');
  const memberPlans = useQuery(MemberPlanListDocument, {
    variables: { take: 100 },
  });
  const paymentMethods = useQuery(PaymentMethodListDocument);
  // staff who may not read the print issues get no list (the error is theirs
  // to ignore): they see the first issue and cannot change it
  const printIssues = useQuery(PrintIssueChoicesDocument, {
    skip: isNew || !printExport,
    errorPolicy: 'all',
  });
  const firstPrintIssues = useMemo(() => {
    // the newest first, as the API lists them
    const issues = [...(printIssues.data?.printIssues ?? [])].sort((a, b) =>
      b.issueDate.localeCompare(a.issueDate)
    );
    const last = issues[0];

    return last ?
        [
          firstPrintIssueOption(last, true),
          ...issues.map(issue => firstPrintIssueOption(issue)),
        ]
      : noPrintIssues;
  }, [printIssues.data]);

  return {
    user: {
      helperText: ({ user }) =>
        user ?
          <OpenInNewTab
            to={`/users/edit/${user.id}`}
            label={t('subscriptionEditView.openUser')}
          />
        : undefined,
    },
    memberPlan: {
      props: entityProps({
        options: memberPlans.data?.memberPlans.nodes ?? noMemberPlans,
        getOptionLabel: memberPlan => memberPlan.name,
        loading: memberPlans.loading,
      }),
      helperText: ({ memberPlan }) =>
        memberPlan ?
          <>
            {t('userSubscriptionEdit.memberPlanMonthlyAmount', {
              currency: memberPlan.currency,
            })}
            {': '}
            {amountText(
              getMonthlyEquivalentRange(memberPlan.periodicityPricing)
                .amountPerMonthMin
            )}
            {' · '}
            <OpenInNewTab
              to={`/memberplans/edit/${memberPlan.id}`}
              label={t('subscriptionEditView.openMemberPlan')}
            />
          </>
        : undefined,
      onValueChange: (memberPlan, { getValues, setValue }) => {
        if (!memberPlan) {
          return;
        }

        const paymentPeriodicity = periodicityForPlan(
          memberPlan,
          getValues('paymentPeriodicity') ?? PaymentPeriodicity.Yearly,
          { isNew }
        );

        setValue('paymentPeriodicity', paymentPeriodicity);
        setValue(
          'monthlyAmount',
          planMonthlyAmountOf(memberPlan, paymentPeriodicity)
        );

        if (!memberPlan.extendable) {
          setValue('autoRenew', false);
        }

        if (memberPlan.extendable !== getValues('extendable')) {
          setValue('extendable', memberPlan.extendable);
          enqueueSnackbar(t('subscriptionEditView.extendableWasChanged'), {
            autoHideDuration: 6000,
          });
        }
      },
    },
    monthlyAmount: {
      helperText: ({ memberPlan, paymentPeriodicity, monthlyAmount }) =>
        (
          paymentPeriodicity === PaymentPeriodicity.Monthly ||
          monthlyAmount === null ||
          monthlyAmount === undefined
        ) ?
          undefined
        : <>
            {t('userSubscriptionEdit.monthlyAmountEquivalent', {
              currency: memberPlan?.currency ?? Currency.Chf,
              amount: amountText(monthlyAmount),
            })}
          </>,
    },
    firstPrintIssue: {
      hidden: isNew || !printExport,
      readOnly: firstPrintIssues.length === 0,
      props: entityProps({
        options: firstPrintIssues,
        getOptionLabel: ({ label, pending }) =>
          pending ?
            t('userSubscriptionEdit.firstPrintIssueNext', { label })
          : label,
        loading: printIssues.loading,
      }),
    },
    paymentMethod: {
      disabled: withoutMemberPlan,
      props: entityProps({
        options: paymentMethods.data?.paymentMethods ?? noPaymentMethods,
        getOptionLabel: paymentMethod => paymentMethod.name,
        loading: paymentMethods.loading,
      }),
    },
  };
}

type SubscriptionCreateFormProps = {
  defaultValues?: FormDefaultValues<typeof subscriptionSchema>;
  closePath: string;
};

export function SubscriptionCreateForm({
  defaultValues,
  closePath,
}: SubscriptionCreateFormProps) {
  const client = useApolloClient();
  const { askMail, actionMailDialog } = useActionMailQuestion();
  const fields = useSubscriptionFields(true);
  const [createSubscription] = useMutation(CreateSubscriptionDocument);
  const subscription = useCreateForm(subscriptionView, {
    title: 'userSubscriptionEdit.createTitle',
    defaultValues,
    paths: pathsBackTo(closePath),
    writePermissions,
    fields: { ...fields, paidUntil: { hidden: true } },
    save: async values => {
      const { data: mailData } = await client.query({
        query: SubscriptionCreationMailDocument,
        variables: {
          userID: values.user.id,
          memberPlanID: values.memberPlan.id,
          paymentMethodID: values.paymentMethod.id,
          paymentPeriodicity: values.paymentPeriodicity,
          autoRenew: values.autoRenew,
        },
        fetchPolicy: 'network-only',
      });
      const mail = mailData?.subscriptionCreationMail;

      if (!mail) {
        throw new Error('Could not look up the mail of this action');
      }

      const decision = await askMail({
        ...mail,
        recipient: mail.recipientEmail ?? values.user.email,
      });

      if (decision === 'cancel') {
        cancelSave();
      }

      const { data } = await createSubscription({
        variables: toCreateSubscriptionVariables(values, skipMailFor(decision)),
      });

      return data?.createSubscription.id;
    },
  });

  return (
    <>
      <FormPage controller={subscription} />
      {actionMailDialog}
    </>
  );
}

type SubscriptionCreateForUserProps = {
  userId: string;
  closePath: string;
};

function SubscriptionCreateForUser({
  userId,
  closePath,
}: SubscriptionCreateForUserProps) {
  const { data } = useQuery(UserDocument, { variables: { id: userId } });

  return data === undefined ? null : (
      <SubscriptionCreateForm
        defaultValues={{ user: data.user }}
        closePath={closePath}
      />
    );
}

type Loaded = {
  readonly subscription: LoadedSubscription;
  readonly deactivated: boolean;
};

function DeactivationStatus({
  deactivation,
  deactivated,
}: {
  deactivation: DeactivationFragment;
  deactivated: boolean;
}) {
  const { t } = useTranslation();

  return (
    <>
      {t(
        deactivated ?
          'userSubscriptionEdit.reactivation.deactivatedSince'
        : 'userSubscriptionEdit.reactivation.deactivatedOn',
        {
          date: new Date(deactivation.date),
          reason: t(reasonKey(deactivation.reason)),
        }
      )}
    </>
  );
}

type SubscriptionEditFormProps = {
  id: string;
  closePath: string;
};

export function SubscriptionEditForm({
  id,
  closePath,
}: SubscriptionEditFormProps) {
  const { askMail, actionMailDialog } = useActionMailQuestion();
  const { t } = useTranslation();
  const fields = useSubscriptionFields(false);
  const showImported = useFeature('legacy-subscriptions');
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const loadSubscription = useQueryLoader(
    SubscriptionDocument,
    { id },
    data => data.subscription
  );
  const [updateSubscription] = useMutation(UpdateSubscriptionDocument);
  const deactivation =
    loaded === null ? null : loaded.subscription.deactivation;
  const deactivated = loaded !== null && loaded.deactivated;
  const importedAt = loaded?.subscription.importedAt;
  const imported =
    showImported && importedAt ?
      t(
        loaded?.subscription.legacy ?
          'userSubscriptionEdit.imported.legacy'
        : 'userSubscriptionEdit.imported.paidHere',
        { date: new Date(importedAt) }
      )
    : null;
  const waitsFromDay =
    loaded?.subscription.firstPrintIssueId ?
      null
    : loaded?.subscription.firstPrintIssueFrom;
  const subscription = useEditForm(subscriptionView, {
    title: 'userSubscriptionEdit.editTitle',
    collab: { resource: 'subscription', id },
    subtitle:
      deactivation === null && imported === null ?
        undefined
      : <>
          {imported}
          {deactivation === null ? null : (
            <DeactivationStatus
              deactivation={deactivation}
              deactivated={deactivated}
            />
          )}
        </>,
    paths: pathsBackTo(closePath),
    readOnly: deactivated,
    writePermissions,
    fields: {
      ...fields,
      firstPrintIssue: {
        ...fields.firstPrintIssue,
        // a start day no issue ships on or after yet: nothing to name, and
        // «no choice» would be wrong
        placeholder:
          waitsFromDay ?
            t('userSubscriptionEdit.firstPrintIssueFromDay', {
              day: dayText(waitsFromDay),
            })
          : undefined,
      },
    },
    headerActions: <SubscriptionActions />,
    load: async () => {
      const record = await loadSubscription();

      setLoaded({
        subscription: record,
        deactivated: deactivatedBefore(record.deactivation, Date.now()),
      });

      return fromSubscription(record);
    },
    save: values =>
      updateSubscription({
        variables: toUpdateSubscriptionVariables(
          id,
          values,
          loaded === null ? [] : propertiesOf(loaded.subscription)
        ),
      }),
  });

  return (
    <SubscriptionContext.Provider
      value={{
        subscription: loaded === null ? null : loaded.subscription,
        deactivated,
        reload: subscription.handle.retry,
        askMail,
      }}
    >
      <FormPage controller={subscription} />
      {actionMailDialog}
    </SubscriptionContext.Provider>
  );
}

function SubscriptionRoute() {
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const userId = searchParams.get('userId');
  const closePath = closePathFor(userId);

  if (id !== undefined) {
    return (
      <SubscriptionEditForm
        key={id}
        id={id}
        closePath={closePath}
      />
    );
  }

  return userId ?
      <SubscriptionCreateForUser
        key={userId}
        userId={userId}
        closePath={closePath}
      />
    : <SubscriptionCreateForm closePath={closePath} />;
}

export function SubscriptionEditView() {
  return (
    <PermissionControl
      qualifyingPermissions={permissions}
      showRejectionMessage
    >
      <SubscriptionRoute />
    </PermissionControl>
  );
}
