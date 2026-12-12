import styled from '@emotion/styled';
import { zodResolver } from '@hookform/resolvers/zod';
import { Checkbox, FormControlLabel, FormHelperText } from '@mui/material';
import {
  BuilderChallengeRef,
  Challenge,
  defaultRegisterSchema,
  requiredRegisterSchema,
  useUser,
  zodAlwaysRefine,
} from '@wepublish/authentication/website';
import { ApiAlert } from '@wepublish/errors/website';
import {
  Currency,
  FullMemberPlanFragment,
  FullPaymentMethodFragment,
  PaymentPeriodicity,
  ProductType,
  RegisterMutationVariables,
  ResubscribeMutationVariables,
  SubscribeMutationVariables,
  SubscribePeriodicityDisplay,
  UserAddressInput,
} from '@wepublish/website/api';
import {
  BuilderSubscribeProps,
  BuilderUserFormFields,
  SubscribeArea,
  Button,
  Link,
  Modal,
  useAsyncAction,
  useWebsiteBuilder,
} from '@wepublish/website/builder';
import {
  ComponentProps,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Controller, FormProvider, useForm } from 'react-hook-form';
import { useTranslation, Trans } from 'react-i18next';
import { MdCheck, MdError } from 'react-icons/md';
import { z } from 'zod';
import { roundUpTo5Cents } from '../formatters/format-currency';
import {
  calculatePeriodAmount,
  getDefaultPeriodicity,
  getPaymentPeriodicyMonths,
  getPeriodPriceRange,
  getPlanPeriodicities,
  monthlyAmountFromPeriodAmount,
  PERIODICITY_ORDER,
} from '../formatters/format-payment-period';
import {
  findMemberPlanRenderSetting,
  getAmountPickerValues,
  isAmountPickerLayout,
  isAmountSliderLayout,
  isFixedAmountLayout,
  showsAmountInput,
} from './member-plan-render-settings';
import { useContinuationText, usePaymentText } from './subscribe-texts';

export const subscribeSchema = z.object({
  memberPlanId: z.string().min(1),
  paymentMethodId: z.string().min(1),
  monthlyAmount: z.coerce.number().gte(0),
  autoRenew: z.boolean(),
  paymentPeriodicity: z.enum([
    PaymentPeriodicity.Monthly,
    PaymentPeriodicity.Quarterly,
    PaymentPeriodicity.Biannual,
    PaymentPeriodicity.Yearly,
    PaymentPeriodicity.Biennial,
    PaymentPeriodicity.Lifetime,
  ]),
  payTransactionFee: z.boolean(),
  discountCode: z.string().nullish(),
  goodieId: z.string().nullish(),
});

export const SubscribeWrapper = styled('form')`
  display: grid;
  gap: ${({ theme }) => theme.spacing(5)};
  align-content: start;
`;

export type SubscribeSectionProps = {
  area?: SubscribeArea | (string & {});
};

const NO_HIDDEN_AREAS: readonly SubscribeArea[] = [];

/**
 * Areas the surrounding form leaves out. A section whose area is listed
 * renders nothing, so its children unmount while the form values are kept.
 */
export const SubscribeHiddenAreasContext =
  createContext<readonly SubscribeArea[]>(NO_HIDDEN_AREAS);

const SubscribeSectionBase = ({
  area,
  ...rest
}: SubscribeSectionProps & ComponentProps<'div'>) => {
  const hiddenAreas = useContext(SubscribeHiddenAreasContext);

  if (area && hiddenAreas.includes(area as SubscribeArea)) {
    return null;
  }

  return (
    <div
      data-area={area}
      {...rest}
    />
  );
};

export const SubscribeSection = styled(
  SubscribeSectionBase
)<SubscribeSectionProps>`
  --grid-area: ${({ area = 'auto' }) => area};
  display: grid;
  gap: ${({ theme }) => theme.spacing(3)};
  align-content: start;

  &:empty {
    display: none;
  }
`;

export const SubscribeAmount = styled('div')`
  display: grid;
  gap: ${({ theme }) => theme.spacing(1)};
  grid-template-columns: 1fr;
  align-items: center;
  padding: ${({ theme }) => theme.spacing(3)};
  border: 1px solid ${({ theme }) => theme.palette.divider};
  border-radius: ${({ theme }) => theme.shape.borderRadius}px;
`;

export const SubscribeAmountText = styled('p')`
  text-align: center;

  ${({ theme }) => theme.breakpoints.up('xs')} {
    margin: ${({ theme }) => theme.spacing(0, 0, 2, 0)};
  }
`;

export const SubscribePayment = styled('div')`
  display: flex;
  flex-flow: row wrap;
  align-items: center;
  flex-grow: 1;
  column-gap: ${({ theme }) => theme.spacing(3)};
  row-gap: ${({ theme }) => theme.spacing(2)};

  &:empty {
    display: none;
  }
`;

export const SubscribeButton = styled(Button)`
  justify-self: center;
`;

export const SubscribeCancelable = styled('div')`
  text-align: center;
  color: ${({ theme }) => theme.palette.grey[500]};
  max-width: 35ch;
  justify-self: center;
`;

export const SubscribeContinuation = styled(SubscribeCancelable)`
  margin-bottom: ${({ theme }) => theme.spacing(1)};
`;

export const SubscribeNarrowSection = styled(SubscribeSection)`
  gap: ${({ theme }) => theme.spacing(1)};
`;

export const SubscribeOpenInvoicesNotice = styled('div')``;

export const SubscribeMemberPlansHeading = styled('div')`
  display: flex;
  flex-flow: row wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: ${({ theme }) => theme.spacing(1, 3)};
`;

export const SubscribeExistingSubscriptionNotice = styled('div')``;

export const clampMonthlyAmount = (amount: number, min: number, max?: number) =>
  Math.min(Math.max(amount, min), max ?? Number.MAX_SAFE_INTEGER);

export const Subscribe = <T extends Exclude<BuilderUserFormFields, 'flair'>>({
  defaults,
  memberPlans,
  memberPlanRenderSettings,
  showGoodies = false,
  showDiscountCodes = false,
  challenge,
  userSubscriptions,
  userInvoices,
  fields = ['firstName', 'password', 'passwordRepeated', 'address'] as T[],
  schema = defaultRegisterSchema,
  className,
  onSubscribe,
  onSubscribeWithRegister,
  onResubscribe,
  deactivateSubscriptionId,
  termsOfServiceUrl,
  transactionFee = amount => roundUpTo5Cents((amount * 0.02) / 100) * 100,
  transactionFeeText,
  returningUserId,
  filterGoodies,
  goodieMinValue,
  fetchSubscribeInfo,
  subscribeInfo,
  periodicityDisplay,
  hiddenAreas = NO_HIDDEN_AREAS,
  onInvalid,
  submitText,
  periodicitiesOfAllPlans = false,
  giftCodeRedemptionUrl,
  giftCodeRedemptionText,
  subscribeExtras,
}: BuilderSubscribeProps<T>) => {
  const {
    meta: { locale, siteTitle },
    elements: { Alert, H5, Paragraph, TextField },
    GoodiePicker,
    SubscribeSummary,
    MemberPlanPicker,
    MemberPlanOfferPicker,
    PaymentMethodPicker,
    PeriodicityPicker,
    PaymentAmountSlider,
    PaymentAmountPicker,
    TransactionFee,
    UserForm,
  } = useWebsiteBuilder();
  const { t } = useTranslation();
  const { hasUser } = useUser();
  const [openConfirm, setOpenConfirm] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<Error>();
  const callAction = useAsyncAction(setLoading, setError);
  const challengeRef = useRef<BuilderChallengeRef>(null);

  const fieldsToDisplay = useMemo(
    () =>
      fields.reduce(
        (obj, field) => ({ ...obj, [field]: true }),
        {} as Record<Exclude<BuilderUserFormFields, 'flair'>, true>
      ),
    [fields]
  );
  const hasUserContext = hasUser || !!returningUserId;

  const useOfferCards =
    periodicityDisplay === SubscribePeriodicityDisplay.OfferCards;
  const usePeriodicityToggle =
    periodicityDisplay === SubscribePeriodicityDisplay.Toggle;
  const usesMonthlyOnlyDisplay = !usePeriodicityToggle && !useOfferCards;

  /**
   * Done like this to avoid type errors due to z.ZodObject vs z.ZodEffect<z.ZodObject>.
   * [Fixed with Zod 4](https://github.com/colinhacks/zod/issues/2474)
   */
  const loggedOutSchema = useMemo(() => {
    let result: z.ZodEffects<any> | z.ZodObject<any> =
      requiredRegisterSchema.merge(
        schema.pick(fieldsToDisplay).merge(subscribeSchema)
      );

    if (fieldsToDisplay.passwordRepeated) {
      result = zodAlwaysRefine(result).refine(
        data => data.password === data.passwordRepeated,
        {
          message: t('user.form.passwordsDoNotMatch'),
          path: ['passwordRepeated'],
        }
      );
    }

    if (fieldsToDisplay.emailRepeated) {
      result = zodAlwaysRefine(result).refine(
        data => data.email === data.emailRepeated,
        {
          message: t('user.form.emailsDoNotMatch'),
          path: ['emailRepeated'],
        }
      );
    }

    return result;
  }, [fieldsToDisplay, schema, t]);

  const loggedInSchema = subscribeSchema;
  const schem = useMemo(
    () =>
      zodAlwaysRefine(
        zodAlwaysRefine(
          hasUserContext ? loggedInSchema : loggedOutSchema
        ).refine(
          data => {
            const memberPlan = memberPlans.data?.memberPlans.nodes.find(
              mb => mb.id === data.memberPlanId
            );
            const validatedPeriodicity =
              usesMonthlyOnlyDisplay ?
                PaymentPeriodicity.Monthly
              : data.paymentPeriodicity;

            return (
              !memberPlan ||
              calculatePeriodAmount(data.monthlyAmount, validatedPeriodicity) >=
                getPeriodPriceRange(memberPlan, validatedPeriodicity).amountMin
            );
          },
          {
            message: t('subscribe.errors.amountBelowMin'),
            path: ['monthlyAmount'],
          }
        )
      ).refine(
        data => {
          const memberPlan = memberPlans.data?.memberPlans.nodes.find(
            mb => mb.id === data.memberPlanId
          );

          return (
            !memberPlan ||
            usesMonthlyOnlyDisplay ||
            getPlanPeriodicities(memberPlan).includes(data.paymentPeriodicity)
          );
        },
        {
          message: t('subscribe.errors.memberPlanUnavailableForPeriodicity'),
          path: ['memberPlanId'],
        }
      ),
    [
      hasUserContext,
      loggedInSchema,
      loggedOutSchema,
      memberPlans.data?.memberPlans.nodes,
      usesMonthlyOnlyDisplay,
      t,
    ]
  );

  const defaultMemberPlan =
    (defaults?.memberPlanSlug ?
      memberPlans.data?.memberPlans.nodes.find(
        memberPlan => memberPlan.slug === defaults?.memberPlanSlug
      )
    : undefined) ??
    memberPlans.data?.memberPlans.nodes.find(
      memberPlan =>
        memberPlan.id ===
        memberPlanRenderSettings?.find(({ isDefault }) => isDefault)
          ?.memberPlanId
    ) ??
    memberPlans.data?.memberPlans.nodes[0];

  const defaultPaymentPeriodicity =
    (
      defaults?.paymentPeriodicity &&
      getPlanPeriodicities(defaultMemberPlan).includes(
        defaults.paymentPeriodicity
      )
    ) ?
      defaults.paymentPeriodicity
    : getDefaultPeriodicity(defaultMemberPlan);

  const form = useForm<
    z.infer<typeof loggedInSchema> | z.infer<typeof loggedOutSchema>
  >({
    resolver: zodResolver(schem),
    defaultValues: {
      ...defaults,
      discountCode: defaults?.discountCode ?? '',
      goodieId: null,
      monthlyAmount: 0,
      autoRenew: true,
      payTransactionFee: false,
      memberPlanId: defaultMemberPlan?.id,
      paymentMethodId:
        defaultMemberPlan?.availablePaymentMethods[0]?.paymentMethods[0]?.id,
      paymentPeriodicity: defaultPaymentPeriodicity,
    },
    mode: 'onTouched',
    reValidateMode: 'onChange',
  });
  const { control, handleSubmit, watch, setValue, resetField, trigger } = form;

  const discountCode = watch<'discountCode'>('discountCode');
  const goodieId = watch<'goodieId'>('goodieId');
  const selectedPaymentMethodId = watch<'paymentMethodId'>('paymentMethodId');
  const selectedPaymentPeriodicity =
    watch<'paymentPeriodicity'>('paymentPeriodicity');
  const selectedMemberPlanId = watch<'memberPlanId'>('memberPlanId');
  const payTransactionFee = watch<'payTransactionFee'>('payTransactionFee');
  const watchedMonthlyAmount = watch<'monthlyAmount'>('monthlyAmount');
  const monthlyAmount =
    watchedMonthlyAmount +
    (payTransactionFee ? transactionFee(watchedMonthlyAmount) : 0);
  const autoRenew = watch<'autoRenew'>('autoRenew');

  const selectedMemberPlan = useMemo(
    () =>
      memberPlans.data?.memberPlans.nodes.find(
        memberPlan => memberPlan.id === selectedMemberPlanId
      ),
    [memberPlans.data?.memberPlans.nodes, selectedMemberPlanId]
  );

  const availableGoodies = useMemo(() => {
    const goodies = (selectedMemberPlan?.goodies ?? []).filter(
      goodie =>
        !goodie.paymentPeriodicities.length ||
        goodie.paymentPeriodicities.includes(selectedPaymentPeriodicity)
    );

    const filteredGoodies =
      filterGoodies ?
        filterGoodies(goodies, { monthlyAmount: watchedMonthlyAmount })
      : goodies;

    const amount =
      monthlyAmount * getPaymentPeriodicyMonths(selectedPaymentPeriodicity);

    if (goodieMinValue && goodieMinValue > amount) {
      return [];
    }

    return filteredGoodies;
  }, [
    selectedMemberPlan?.goodies,
    filterGoodies,
    watchedMonthlyAmount,
    monthlyAmount,
    selectedPaymentPeriodicity,
    goodieMinValue,
  ]);

  const planPeriodicities = useMemo(
    () => getPlanPeriodicities(selectedMemberPlan),
    [selectedMemberPlan]
  );

  const togglePeriodicities = useMemo(() => {
    const plans = memberPlans.data?.memberPlans.nodes ?? [];

    return periodicitiesOfAllPlans ?
        PERIODICITY_ORDER.filter(periodicity =>
          plans.some(memberPlan =>
            getPlanPeriodicities(memberPlan).includes(periodicity)
          )
        )
      : planPeriodicities;
  }, [
    periodicitiesOfAllPlans,
    memberPlans.data?.memberPlans.nodes,
    planPeriodicities,
  ]);

  const availablePaymentMethodsForPeriodicity = useMemo(
    () =>
      selectedMemberPlan?.availablePaymentMethods.filter(
        availablePaymentMethod =>
          availablePaymentMethod.paymentPeriodicities.includes(
            selectedPaymentPeriodicity
          )
      ) ?? [],
    [selectedMemberPlan?.availablePaymentMethods, selectedPaymentPeriodicity]
  );

  const selectedAvailablePaymentMethod = useMemo(
    () =>
      availablePaymentMethodsForPeriodicity.find(availablePaymentMethod =>
        availablePaymentMethod.paymentMethods.find(
          ({ id }) => id === selectedPaymentMethodId
        )
      ),
    [availablePaymentMethodsForPeriodicity, selectedPaymentMethodId]
  );

  const allPaymentMethods = useMemo(
    () =>
      (availablePaymentMethodsForPeriodicity.flatMap(
        ({ paymentMethods }) => paymentMethods
      ) as FullPaymentMethodFragment[]) ?? [],
    [availablePaymentMethodsForPeriodicity]
  );

  const amountPeriodicity =
    usesMonthlyOnlyDisplay ?
      PaymentPeriodicity.Monthly
    : selectedPaymentPeriodicity;

  const requiredPeriodicity =
    usesMonthlyOnlyDisplay ? undefined : selectedPaymentPeriodicity;

  const selectedPlanUnavailable =
    !!requiredPeriodicity &&
    !useOfferCards &&
    !!selectedMemberPlan &&
    !getPlanPeriodicities(selectedMemberPlan).includes(requiredPeriodicity);

  const isDonation = selectedMemberPlan?.productType === ProductType.Donation;

  const selectedRenderSetting = findMemberPlanRenderSetting(
    memberPlanRenderSettings,
    selectedMemberPlan?.id
  );
  const selectedLayout = selectedRenderSetting?.layout;

  const periodPriceRange = useMemo(
    () =>
      selectedMemberPlan ?
        getPeriodPriceRange(selectedMemberPlan, amountPeriodicity)
      : null,
    [selectedMemberPlan, amountPeriodicity]
  );

  const hasFixedPrice =
    !!periodPriceRange &&
    periodPriceRange.amountMax != null &&
    periodPriceRange.amountMin === periodPriceRange.amountMax;

  const shouldHidePaymentAmount =
    hasFixedPrice ||
    (selectedLayout ? isFixedAmountLayout(selectedLayout) : !periodPriceRange);

  const discountPercent =
    subscribeInfo.data?.createSubscriptionInfo.discountPercent ?? 0;

  const paymentText = usePaymentText({
    autoRenew,
    memberPlan: selectedMemberPlan?.name ?? '',
    extendable: selectedMemberPlan?.extendable ?? true,
    productType: selectedMemberPlan?.productType ?? ProductType.Subscription,
    paymentPeriodicity: selectedPaymentPeriodicity,
    monthlyAmount: monthlyAmount * (1 - discountPercent),
    currency: selectedMemberPlan?.currency ?? Currency.Chf,
    siteTitle,
    locale,
  });

  const continuationText = useContinuationText({
    memberPlan: selectedMemberPlan?.name ?? '',
    paymentPeriodicity: selectedPaymentPeriodicity,
    monthlyAmount,
    currency: selectedMemberPlan?.currency ?? Currency.Chf,
    locale,
  });

  const supportText = usePaymentText({
    type: 'support',
    autoRenew: true,
    memberPlan: selectedMemberPlan?.name ?? '',
    extendable: selectedMemberPlan?.extendable ?? true,
    productType: selectedMemberPlan?.productType ?? ProductType.Subscription,
    // the text above the amount follows the denomination of the amount input
    paymentPeriodicity: amountPeriodicity,
    monthlyAmount: watchedMonthlyAmount,
    currency: selectedMemberPlan?.currency ?? Currency.Chf,
    siteTitle,
    locale,
  });

  const onSubmit = handleSubmit(
    data => {
      challengeRef.current?.reset();

      if (
        subscribeInfo.data?.createSubscriptionInfo.discountCodeValid === false
      ) {
        return;
      }

      // what the tenant adds, e.g. the first printed issue; false: not yet
      const extras = subscribeExtras?.() ?? {};

      if (extras === false) {
        return;
      }

      const subscribeData: SubscribeMutationVariables = {
        monthlyAmount,
        memberPlanId: data.memberPlanId,
        paymentMethodId: data.paymentMethodId,
        paymentPeriodicity: data.paymentPeriodicity,
        autoRenew: data.autoRenew,
        discountCode: data.discountCode,
        goodieId: data.goodieId,
        ...extras,
      };

      if (hasUser) {
        return callAction(onSubscribe)(subscribeData);
      }

      if (returningUserId) {
        const resubscribeData: ResubscribeMutationVariables = {
          ...subscribeData,
          userId: returningUserId,
        };

        return callAction(onResubscribe)(resubscribeData);
      }

      const {
        address,
        challengeAnswer,
        email,
        birthday,
        password,
        name,
        firstName,
      } = data as z.infer<typeof loggedOutSchema>;

      const registerData = {
        birthday,
        email,
        password,
        name,
        firstName,
        address: address as UserAddressInput,
        challengeAnswer,
      } as RegisterMutationVariables;

      return callAction(onSubscribeWithRegister)({
        register: registerData,
        subscribe: subscribeData,
      });
    },
    errors => {
      onInvalid?.(errors);
      console.warn(errors);
    }
  );

  const validateSelection = useCallback(
    () => trigger(['memberPlanId', 'paymentPeriodicity', 'monthlyAmount']),
    [trigger]
  );

  const amountDefaultKey =
    usesMonthlyOnlyDisplay ? selectedMemberPlanId : (
      `${selectedMemberPlanId}:${amountPeriodicity}`
    );
  const appliedAmountDefaultKey = useRef<string | undefined>(undefined);

  useEffect(() => {
    if (
      !selectedMemberPlan ||
      appliedAmountDefaultKey.current === amountDefaultKey
    ) {
      return;
    }

    appliedAmountDefaultKey.current = amountDefaultKey;

    const { amountMin, amountTarget } = getPeriodPriceRange(
      selectedMemberPlan,
      amountPeriodicity
    );

    setValue<'monthlyAmount'>(
      'monthlyAmount',
      monthlyAmountFromPeriodAmount(
        amountTarget || amountMin,
        amountPeriodicity
      )
    );
  }, [amountDefaultKey, selectedMemberPlan, amountPeriodicity, setValue]);

  // On a statically generated page the query string (e.g. `?mail=…`) is only
  // known after hydration, when `useForm` has already taken its defaults.
  // Late contact defaults are filled in unless the reader has typed there.
  const {
    email: defaultEmail,
    firstName: defaultFirstName,
    name: defaultName,
  } = defaults ?? {};

  useEffect(() => {
    const contactDefaults = {
      email: defaultEmail,
      firstName: defaultFirstName,
      name: defaultName,
    };

    for (const [key, value] of Object.entries(contactDefaults)) {
      const name = key as 'email';

      if (value && !form.getFieldState(name).isDirty) {
        setValue(name, value);
      }
    }
  }, [defaultEmail, defaultFirstName, defaultName, form, setValue]);

  useEffect(() => {
    if (challenge.data?.challenge.challengeID) {
      setValue<'challengeAnswer.challengeID'>(
        'challengeAnswer.challengeID',
        challenge.data.challenge.challengeID
      );
    }
  }, [challenge, setValue]);

  useEffect(() => {
    if (selectedAvailablePaymentMethod?.forceAutoRenewal) {
      setValue<'autoRenew'>('autoRenew', true);
    }

    if (selectedMemberPlan && !selectedMemberPlan.extendable) {
      setValue<'autoRenew'>('autoRenew', false);
    }
  }, [
    selectedAvailablePaymentMethod?.forceAutoRenewal,
    selectedMemberPlan,
    setValue,
  ]);

  useEffect(() => {
    if (
      allPaymentMethods.length &&
      !allPaymentMethods.find(({ id }) => id === selectedPaymentMethodId)
    ) {
      setValue<'paymentMethodId'>('paymentMethodId', allPaymentMethods[0].id);
    }
  }, [setValue, allPaymentMethods, selectedPaymentMethodId]);

  useEffect(() => {
    // the toggle picks another plan for a periodicity this one lacks
    if (
      periodicitiesOfAllPlans &&
      togglePeriodicities.includes(selectedPaymentPeriodicity)
    ) {
      return;
    }

    if (
      planPeriodicities.length &&
      !planPeriodicities.includes(selectedPaymentPeriodicity)
    ) {
      setValue<'paymentPeriodicity'>(
        'paymentPeriodicity',
        getDefaultPeriodicity(selectedMemberPlan) ?? planPeriodicities[0]
      );
    }
  }, [
    periodicitiesOfAllPlans,
    togglePeriodicities,
    planPeriodicities,
    selectedMemberPlan,
    setValue,
    selectedPaymentPeriodicity,
  ]);

  useEffect(() => {
    if (useOfferCards || !requiredPeriodicity) {
      return;
    }

    const offersPeriodicity = (memberPlan: FullMemberPlanFragment) =>
      getPlanPeriodicities(memberPlan).includes(requiredPeriodicity);

    if (selectedMemberPlan && offersPeriodicity(selectedMemberPlan)) {
      return;
    }

    const fallback =
      memberPlans.data?.memberPlans.nodes.find(offersPeriodicity);

    if (fallback) {
      setValue<'memberPlanId'>('memberPlanId', fallback.id);
    }
  }, [
    useOfferCards,
    requiredPeriodicity,
    selectedMemberPlan,
    memberPlans.data?.memberPlans.nodes,
    setValue,
  ]);

  useEffect(() => {
    if (!selectedMemberPlanId) {
      return;
    }

    fetchSubscribeInfo({
      variables: {
        memberPlanId: selectedMemberPlanId,
        discountCode,
      },
    });
  }, [fetchSubscribeInfo, selectedMemberPlanId, discountCode]);

  useEffect(() => {
    if (goodieId && !availableGoodies.some(({ id }) => id === goodieId)) {
      setValue<'goodieId'>('goodieId', null);
    }
  }, [availableGoodies, goodieId, setValue]);

  const alreadyHasSubscription = useMemo(() => {
    if (deactivateSubscriptionId) {
      return;
    }

    return (
      userSubscriptions.data?.userSubscriptions.some(
        ({ memberPlan, deactivation }) =>
          memberPlan.id === selectedMemberPlanId &&
          memberPlan.productType === ProductType.Subscription &&
          !deactivation
      ) ?? false
    );
  }, [
    deactivateSubscriptionId,
    userSubscriptions.data?.userSubscriptions,
    selectedMemberPlanId,
  ]);

  const hasOpenInvoices = useMemo(() => {
    if (deactivateSubscriptionId) {
      return;
    }

    return (
      userInvoices.data?.userInvoices.some(
        invoice => !invoice.canceledAt && !invoice.paidAt
      ) ?? false
    );
  }, [deactivateSubscriptionId, userInvoices.data?.userInvoices]);

  const amountPerMonthMin =
    periodPriceRange ?
      monthlyAmountFromPeriodAmount(
        periodPriceRange.amountMin,
        amountPeriodicity
      )
    : 500;
  const amountPerMonthMax =
    periodPriceRange?.amountMax != null ?
      monthlyAmountFromPeriodAmount(
        periodPriceRange.amountMax,
        amountPeriodicity
      )
    : undefined;
  const amountPerMonthTarget =
    periodPriceRange?.amountTarget != null ?
      monthlyAmountFromPeriodAmount(
        periodPriceRange.amountTarget,
        amountPeriodicity
      )
    : undefined;

  return (
    <FormProvider {...form}>
      <SubscribeHiddenAreasContext value={hiddenAreas}>
        <SubscribeWrapper
          className={className}
          onSubmit={onSubmit}
          noValidate
        >
          {!hasUser && returningUserId && (
            <SubscribeSection area="returning">
              <H5 component="h2">
                <span data-sentry-mask>
                  {t('subscribe.greeting', {
                    name: `${defaults?.firstName ?? ''} ${defaults?.name ?? ''}`.trim(),
                  })}
                </span>
              </H5>
            </SubscribeSection>
          )}

          <SubscribeSection area="notices">
            {hasOpenInvoices && (
              <SubscribeOpenInvoicesNotice>
                <Alert severity="warning">
                  <Trans
                    i18nKey="subscribe.warning.openInvoices"
                    components={{ Link: <Link /> }}
                  />
                </Alert>
              </SubscribeOpenInvoicesNotice>
            )}

            {alreadyHasSubscription && (
              <SubscribeExistingSubscriptionNotice>
                <Alert severity="warning">
                  <Trans
                    i18nKey="subscribe.warning.alreadyHasSubscription"
                    components={{ Link: <Link /> }}
                  />
                </Alert>
              </SubscribeExistingSubscriptionNotice>
            )}
          </SubscribeSection>

          {usePeriodicityToggle && (
            <SubscribeSection area="periodicity">
              <Controller
                name={'paymentPeriodicity'}
                control={control}
                render={({ field }) => (
                  <PeriodicityPicker
                    {...field}
                    onChange={periodicity => field.onChange(periodicity)}
                    periodicities={togglePeriodicities}
                    variant={usePeriodicityToggle ? 'toggle' : 'select'}
                    memberPlan={selectedMemberPlan}
                  />
                )}
              />
            </SubscribeSection>
          )}

          <SubscribeSection area="memberPlans">
            {giftCodeRedemptionUrl ?
              <SubscribeMemberPlansHeading>
                {(memberPlans.data?.memberPlans.nodes.length ?? 0) > 1 && (
                  <H5 component="h2">{t('subscribe.chooseSubscription')}</H5>
                )}

                <Link href={giftCodeRedemptionUrl}>
                  {giftCodeRedemptionText ||
                    t('subscribe.giftCodeRedemption.link')}
                </Link>
              </SubscribeMemberPlansHeading>
            : (memberPlans.data?.memberPlans.nodes.length ?? 0) > 1 && (
                <H5 component="h2">{t('subscribe.chooseSubscription')}</H5>
              )
            }

            {useOfferCards ?
              <Controller
                name={'memberPlanId'}
                control={control}
                render={({ field }) => (
                  <MemberPlanOfferPicker
                    name={field.name}
                    value={{
                      memberPlanId: selectedMemberPlanId,
                      paymentPeriodicity: selectedPaymentPeriodicity,
                    }}
                    onChange={offer => {
                      field.onChange(offer.memberPlanId);
                      setValue<'paymentPeriodicity'>(
                        'paymentPeriodicity',
                        offer.paymentPeriodicity
                      );
                    }}
                    memberPlans={memberPlans.data?.memberPlans.nodes ?? []}
                    memberPlanRenderSettings={memberPlanRenderSettings}
                    amount={watchedMonthlyAmount}
                    onAmountChange={monthlyAmount =>
                      setValue<'monthlyAmount'>('monthlyAmount', monthlyAmount)
                    }
                  />
                )}
              />
            : <Controller
                name={'memberPlanId'}
                control={control}
                render={({ field }) => (
                  <MemberPlanPicker
                    {...field}
                    onChange={memberPlanId => {
                      const memberPlan =
                        memberPlans.data?.memberPlans.nodes.find(
                          ({ id }) => id === memberPlanId
                        );
                      const periodicity = getDefaultPeriodicity(memberPlan);

                      if (
                        periodicitiesOfAllPlans &&
                        requiredPeriodicity &&
                        periodicity &&
                        !getPlanPeriodicities(memberPlan).includes(
                          requiredPeriodicity
                        )
                      ) {
                        setValue<'paymentPeriodicity'>(
                          'paymentPeriodicity',
                          periodicity
                        );
                      }

                      field.onChange(memberPlanId);
                    }}
                    memberPlans={memberPlans.data?.memberPlans.nodes ?? []}
                    paymentPeriodicity={amountPeriodicity}
                    requiredPeriodicity={
                      periodicitiesOfAllPlans ? undefined : requiredPeriodicity
                    }
                    memberPlanRenderSettings={memberPlanRenderSettings}
                    amount={watchedMonthlyAmount}
                    onAmountChange={monthlyAmount =>
                      setValue<'monthlyAmount'>('monthlyAmount', monthlyAmount)
                    }
                  />
                )}
              />
            }

            {memberPlans.error && (
              <ApiAlert
                error={memberPlans.error}
                severity="error"
              />
            )}
          </SubscribeSection>

          <SubscribeSection area="monthlyAmount">
            {!shouldHidePaymentAmount && (
              <Controller
                name={'monthlyAmount'}
                control={control}
                render={({ field, fieldState: { error } }) => (
                  <SubscribeAmount>
                    <Paragraph
                      component={SubscribeAmountText}
                      gutterBottom={false}
                    >
                      {supportText}
                    </Paragraph>

                    {isAmountPickerLayout(selectedLayout) && (
                      <PaymentAmountPicker
                        {...field}
                        onChange={amount =>
                          field.onChange(
                            clampMonthlyAmount(
                              +amount,
                              amountPerMonthMin,
                              amountPerMonthMax
                            )
                          )
                        }
                        error={error}
                        donate={isDonation}
                        amountPerMonthMin={amountPerMonthMin}
                        amountPerMonthMax={amountPerMonthMax}
                        amountPerMonthTarget={amountPerMonthTarget}
                        currency={selectedMemberPlan?.currency ?? Currency.Chf}
                        paymentPeriodicity={amountPeriodicity}
                        presetAmounts={getAmountPickerValues(
                          selectedLayout,
                          amountPeriodicity
                        )}
                        showInput={showsAmountInput(selectedLayout)}
                      />
                    )}

                    {isAmountSliderLayout(selectedLayout) && (
                      <PaymentAmountSlider
                        {...field}
                        error={error}
                        donate={isDonation}
                        amountPerMonthMin={amountPerMonthMin}
                        amountPerMonthMax={amountPerMonthMax}
                        amountPerMonthTarget={amountPerMonthTarget}
                        currency={selectedMemberPlan?.currency ?? Currency.Chf}
                        paymentPeriodicity={amountPeriodicity}
                        showInput={showsAmountInput(selectedLayout)}
                      />
                    )}
                  </SubscribeAmount>
                )}
              />
            )}
          </SubscribeSection>

          <SubscribeSection area="summary">
            <SubscribeSummary
              memberPlan={selectedMemberPlan}
              paymentPeriodicity={selectedPaymentPeriodicity}
              monthlyAmount={watchedMonthlyAmount}
              periodAmount={calculatePeriodAmount(
                watchedMonthlyAmount,
                selectedPaymentPeriodicity
              )}
              currency={selectedMemberPlan?.currency ?? Currency.Chf}
              selectedPlanUnavailable={selectedPlanUnavailable}
              validateSelection={validateSelection}
            />
          </SubscribeSection>

          {!hasUserContext && (
            <SubscribeSection area={'userForm'}>
              <UserForm
                control={control}
                fields={fields}
              />
            </SubscribeSection>
          )}

          <SubscribeSection area="paymentPeriodicity">
            {allPaymentMethods.length > 1 && (
              <H5 component="h2">{t('subscribe.choosePaymentMethod')}</H5>
            )}

            <SubscribePayment>
              <Controller
                name={'paymentMethodId'}
                control={control}
                render={({ field }) => (
                  <PaymentMethodPicker
                    {...field}
                    onChange={paymentMethodId =>
                      field.onChange(paymentMethodId)
                    }
                    paymentMethods={allPaymentMethods}
                  />
                )}
              />

              {!useOfferCards && !usePeriodicityToggle && (
                <Controller
                  name={'paymentPeriodicity'}
                  control={control}
                  render={({ field }) => (
                    <PeriodicityPicker
                      {...field}
                      onChange={periodicity => field.onChange(periodicity)}
                      periodicities={planPeriodicities}
                      memberPlan={selectedMemberPlan}
                    />
                  )}
                />
              )}

              {!selectedAvailablePaymentMethod?.forceAutoRenewal &&
                selectedMemberPlan?.extendable && (
                  <Controller
                    name={'autoRenew'}
                    control={control}
                    render={({ field }) => (
                      <FormControlLabel
                        {...field}
                        control={
                          <Checkbox
                            checked={field.value}
                            disabled={
                              selectedAvailablePaymentMethod?.forceAutoRenewal
                            }
                          />
                        }
                        label="Automatisch erneuern"
                      />
                    )}
                  />
                )}
            </SubscribePayment>
          </SubscribeSection>

          {showGoodies && (
            <SubscribeSection area="goodie">
              <H5 component="h2">{t('subscribe.goodie.title')}</H5>

              <Controller
                name={'goodieId'}
                control={control}
                render={({ field, fieldState: { error: fieldError } }) => (
                  <div>
                    <GoodiePicker
                      {...field}
                      value={field.value}
                      onChange={goodieId => field.onChange(goodieId)}
                      goodies={availableGoodies}
                      disabled={!availableGoodies.length}
                    />

                    {!!fieldError && (
                      <FormHelperText error={!!fieldError}>
                        {fieldError?.message}
                      </FormHelperText>
                    )}
                  </div>
                )}
              />
            </SubscribeSection>
          )}

          {showDiscountCodes && (
            <SubscribeNarrowSection area="discountCode">
              <Controller
                name={'discountCode'}
                control={control}
                render={({ field, fieldState: { error } }) => (
                  <div>
                    <div
                      css={{
                        display: 'flex',
                        flexFlow: 'row',
                        alignItems: 'center',
                        gap: 8,
                      }}
                    >
                      <TextField
                        {...field}
                        value={field.value ?? ''}
                        label={t('subscribe.discountCode.label')}
                        error={!!error}
                        autoComplete="discountCode"
                        sx={{ maxWidth: 200 }}
                      />

                      {!!subscribeInfo.data?.createSubscriptionInfo
                        .discountPercent && (
                        <Alert
                          severity="success"
                          icon={<MdCheck />}
                        >
                          {t('subscribe.discountCode.discountApplied', {
                            discountPercent:
                              subscribeInfo.data?.createSubscriptionInfo
                                .discountPercent * 100,
                          })}
                        </Alert>
                      )}

                      {subscribeInfo.data?.createSubscriptionInfo
                        .discountCodeValid === false && (
                        <Alert
                          severity="error"
                          icon={<MdError />}
                        >
                          {t('subscribe.discountCode.invalid')}
                        </Alert>
                      )}
                    </div>

                    {!!error && (
                      <FormHelperText error={!!error}>
                        {error?.message}
                      </FormHelperText>
                    )}
                  </div>
                )}
              />
            </SubscribeNarrowSection>
          )}

          {!hasUserContext && (
            <SubscribeSection area="challenge">
              <H5 component="h2">{t('subscribe.spamProtection')}</H5>

              {challenge.data?.challenge && (
                <Controller
                  name={'challengeAnswer.challengeSolution'}
                  control={control}
                  render={({ field, fieldState: { error } }) => (
                    <Challenge
                      {...field}
                      challengeRef={challengeRef}
                      value={field.value || ''}
                      onChange={field.onChange}
                      challenge={challenge.data!.challenge}
                      label={t('subscribe.captcha')}
                      error={!!error}
                      helperText={error?.message}
                    />
                  )}
                />
              )}

              {challenge.error && (
                <ApiAlert
                  error={challenge.error}
                  severity="error"
                />
              )}
            </SubscribeSection>
          )}

          {error && (
            <ApiAlert
              error={error as Error}
              severity="error"
            />
          )}

          {!!watchedMonthlyAmount && (
            <SubscribeSection area="transactionFee">
              <Controller
                name={'payTransactionFee'}
                control={control}
                render={({ field: feeField }) => (
                  <TransactionFee
                    text={transactionFeeText}
                    {...feeField}
                  />
                )}
              />
            </SubscribeSection>
          )}

          <SubscribeNarrowSection area="submit">
            <SubscribeButton
              size={'large'}
              disabled={
                (!hasUserContext && challenge.loading) ||
                userInvoices.loading ||
                userSubscriptions.loading ||
                loading ||
                selectedPlanUnavailable
              }
              loading={loading}
              type="submit"
              onClick={e => {
                if (hasOpenInvoices || alreadyHasSubscription) {
                  e.preventDefault();
                  setOpenConfirm(true);
                }
              }}
            >
              {submitText ?? paymentText}
            </SubscribeButton>

            {!!discountPercent &&
              autoRenew &&
              (selectedMemberPlan?.extendable ?? true) && (
                <SubscribeContinuation>
                  {continuationText}
                </SubscribeContinuation>
              )}

            {autoRenew && termsOfServiceUrl ?
              <Link
                underline={'hover'}
                href={termsOfServiceUrl}
              >
                <SubscribeCancelable>
                  {t('subscribe.cancellable')}
                </SubscribeCancelable>
              </Link>
            : autoRenew && (
                <SubscribeCancelable>
                  {t('subscribe.cancellable')}
                </SubscribeCancelable>
              )
            }
          </SubscribeNarrowSection>

          <Modal
            open={openConfirm}
            onSubmit={() => {
              onSubmit();
              setOpenConfirm(false);
            }}
            onCancel={() => setOpenConfirm(false)}
            title={t('subscribe.warning.confirmationTitle')}
            submitText={paymentText}
          >
            {hasOpenInvoices && (
              <Paragraph gutterBottom={false}>
                <Trans
                  i18nKey="subscribe.warning.openInvoices"
                  components={{ Link: <Link /> }}
                />
              </Paragraph>
            )}

            {alreadyHasSubscription && (
              <Paragraph gutterBottom={false}>
                <Trans
                  i18nKey="subscribe.warning.alreadyHasSubscription"
                  components={{ Link: <Link /> }}
                />
              </Paragraph>
            )}
          </Modal>
        </SubscribeWrapper>
      </SubscribeHiddenAreasContext>
    </FormProvider>
  );
};
