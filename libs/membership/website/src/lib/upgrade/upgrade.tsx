import { zodResolver } from '@hookform/resolvers/zod';
import {
  Currency,
  FullPaymentMethodFragment,
  PaymentPeriodicity,
  ProductType,
  UpgradeMutationVariables,
} from '@wepublish/website/api';
import {
  BuilderUpgradeProps,
  Link,
  useAsyncAction,
  useWebsiteBuilder,
} from '@wepublish/website/builder';
import { useEffect, useMemo, useState } from 'react';
import { Controller, FormProvider, useForm } from 'react-hook-form';
import { z } from 'zod';
import { formatCurrency, roundUpTo5Cents } from '../formatters/format-currency';

import { ApiAlert } from '@wepublish/errors/website';
import { FormHelperText } from '@mui/material';
import { MdCheck, MdError } from 'react-icons/md';
import { Trans, useTranslation } from 'react-i18next';
import {
  clampMonthlyAmount,
  SubscribeAmount,
  SubscribeAmountText,
  SubscribeButton,
  SubscribeCancelable,
  SubscribeContinuation,
  SubscribeMemberPlansHeading,
  SubscribeNarrowSection,
  SubscribePayment,
  subscribeSchema,
  SubscribeSection,
  SubscribeWrapper,
} from '../subscribe/subscribe';
import {
  useContinuationText,
  usePaymentText,
  useUpgradeText,
} from '../subscribe/subscribe-texts';
import {
  findMemberPlanRenderSetting,
  getAmountPickerValues,
  isAmountPickerLayout,
  isAmountSliderLayout,
  isFixedAmountLayout,
  showsAmountInput,
} from '../subscribe/member-plan-render-settings';
import styled from '@emotion/styled';
import {
  getPaymentPeriodicyMonths,
  getMonthlyEquivalentRange,
  getPeriodPriceRange,
  monthlyAmountFromPeriodAmount,
} from '../formatters/format-payment-period';

const upgradeSchema = subscribeSchema.pick({
  memberPlanId: true,
  monthlyAmount: true,
  paymentMethodId: true,
  payTransactionFee: true,
  goodieId: true,
  discountCode: true,
});

export const UpgradeInformation = styled('div')`
  padding: ${({ theme }) => theme.spacing(2)};
  background-color: ${({ theme }) => theme.palette.grey['100']};
  border-radius: ${({ theme }) => theme.shape.borderRadius}px;
  max-width: 65ch;
  justify-self: center;
`;

export const Upgrade = ({
  defaults,
  memberPlans,
  memberPlanRenderSettings,
  subscriptionToUpgrade,
  className,
  upgradeInfo,
  onSelect,
  onUpgrade,
  donate,
  showGoodies = false,
  showDiscountCodes = false,
  goodieMinValue,
  goodieMinValueAppliesToUpgrade = false,
  hideRepeatGoodieOnUpgrade = false,
  termsOfServiceUrl,
  transactionFee = amount => roundUpTo5Cents((amount * 0.02) / 100) * 100,
  transactionFeeText,
  giftCodeRedemptionUrl,
  giftCodeRedemptionText,
}: BuilderUpgradeProps) => {
  const {
    meta: { locale, siteTitle },
    elements: { Alert, H5, Paragraph, TextField },
    GoodiePicker,
    MemberPlanPicker,
    PaymentMethodPicker,
    PaymentAmountSlider,
    PaymentAmountPicker,
    TransactionFee,
  } = useWebsiteBuilder();
  const { t } = useTranslation();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<Error>();
  const callAction = useAsyncAction(setLoading, setError);

  const availableMemberplans = useMemo(
    () =>
      memberPlans.data?.memberPlans.nodes.filter(
        mb =>
          mb.extendable &&
          mb.id !== subscriptionToUpgrade.memberPlan.id &&
          getMonthlyEquivalentRange(mb).amountPerMonthMin >
            getMonthlyEquivalentRange(subscriptionToUpgrade.memberPlan)
              .amountPerMonthMin
      ) ?? [],
    [memberPlans.data?.memberPlans.nodes, subscriptionToUpgrade.memberPlan]
  );

  const form = useForm<z.infer<typeof upgradeSchema>>({
    resolver: zodResolver(upgradeSchema),
    mode: 'onTouched',
    reValidateMode: 'onChange',
    defaultValues: {
      monthlyAmount: 0,
      goodieId: null,
      discountCode: defaults?.discountCode ?? '',
      memberPlanId:
        defaults?.memberPlanSlug ?
          availableMemberplans.find(
            memberPlan => memberPlan.slug === defaults?.memberPlanSlug
          )?.id
        : availableMemberplans[0]?.id,
    },
  });
  const { control, handleSubmit, watch, setValue, resetField } = form;

  const selectedPaymentMethodId = watch('paymentMethodId');
  const selectedMemberPlanId = watch('memberPlanId');
  const payTransactionFee = watch('payTransactionFee');
  const discountCode = watch('discountCode');
  const watchedMonthlyAmount = watch<'monthlyAmount'>('monthlyAmount') ?? 0;
  const monthlyAmount =
    watchedMonthlyAmount +
    (payTransactionFee ? transactionFee(watchedMonthlyAmount) : 0);
  const goodieId = watch('goodieId');

  const selectedMemberPlan = useMemo(
    () =>
      availableMemberplans.find(
        memberPlan => memberPlan.id === selectedMemberPlanId
      ),
    [availableMemberplans, selectedMemberPlanId]
  );

  const hideGoodieForExistingGoodie =
    hideRepeatGoodieOnUpgrade && !!subscriptionToUpgrade.goodie;

  const availableGoodies = useMemo(() => {
    if (hideGoodieForExistingGoodie) {
      return [];
    }

    const deltaYearly =
      (monthlyAmount - subscriptionToUpgrade.monthlyAmount) *
      getPaymentPeriodicyMonths(subscriptionToUpgrade.paymentPeriodicity);

    if (
      goodieMinValueAppliesToUpgrade &&
      goodieMinValue &&
      goodieMinValue > deltaYearly
    ) {
      return [];
    }

    return (selectedMemberPlan?.goodies ?? []).filter(
      goodie =>
        !goodie.paymentPeriodicities.length ||
        goodie.paymentPeriodicities.includes(
          subscriptionToUpgrade.paymentPeriodicity
        )
    );
  }, [
    hideGoodieForExistingGoodie,
    monthlyAmount,
    subscriptionToUpgrade.monthlyAmount,
    subscriptionToUpgrade.paymentPeriodicity,
    goodieMinValueAppliesToUpgrade,
    goodieMinValue,
    selectedMemberPlan?.goodies,
  ]);

  const allPaymentMethods = useMemo(
    () =>
      (selectedMemberPlan?.availablePaymentMethods?.flatMap(
        ({ paymentMethods }) => paymentMethods
      ) as FullPaymentMethodFragment[]) ?? [],
    [selectedMemberPlan?.availablePaymentMethods]
  );

  const isDonation = selectedMemberPlan?.productType === ProductType.Donation;

  const selectedRenderSetting = findMemberPlanRenderSetting(
    memberPlanRenderSettings,
    selectedMemberPlan?.id
  );
  const selectedLayout = selectedRenderSetting?.layout;

  const continuationText = useContinuationText({
    currency: selectedMemberPlan?.currency ?? Currency.Chf,
    paymentPeriodicity: subscriptionToUpgrade.paymentPeriodicity,
    memberPlan: selectedMemberPlan?.name ?? '',
    monthlyAmount,
    locale,
  });

  const supportText = usePaymentText({
    type: 'support',
    autoRenew: true,
    extendable: selectedMemberPlan?.extendable ?? true,
    memberPlan: selectedMemberPlan?.name ?? '',
    paymentPeriodicity: PaymentPeriodicity.Monthly,
    monthlyAmount: watchedMonthlyAmount,
    currency: selectedMemberPlan?.currency ?? Currency.Chf,
    productType: subscriptionToUpgrade.memberPlan.productType,
    siteTitle,
    locale,
  });

  const upgradeText = useUpgradeText({
    memberPlan: selectedMemberPlan?.name ?? '',
    productType: subscriptionToUpgrade.memberPlan.productType,
    paymentPeriodicity: subscriptionToUpgrade.paymentPeriodicity,
    monthlyAmount,
    discount: upgradeInfo.data?.upgradeUserSubscriptionInfo.discountAmount ?? 0,
    discountPercent:
      upgradeInfo.data?.upgradeUserSubscriptionInfo.discountPercent ?? 0,
    currency: selectedMemberPlan?.currency ?? Currency.Chf,
    locale,
  });

  const onSubmit = handleSubmit(data => {
    if (
      upgradeInfo.data?.upgradeUserSubscriptionInfo.discountCodeValid === false
    ) {
      return;
    }

    const upgradeData: UpgradeMutationVariables = {
      monthlyAmount,
      memberPlanId: data.memberPlanId,
      paymentMethodId: data.paymentMethodId,
      subscriptionId: subscriptionToUpgrade.id,
      goodieId: data.goodieId,
      discountCode: data.discountCode,
    };

    return callAction(onUpgrade)(upgradeData);
  }, console.warn);

  useEffect(() => {
    if (selectedMemberPlan) {
      const { amountMin, amountTarget } = getPeriodPriceRange(
        selectedMemberPlan,
        subscriptionToUpgrade.paymentPeriodicity
      );
      setValue(
        'monthlyAmount',
        monthlyAmountFromPeriodAmount(
          amountTarget || amountMin,
          subscriptionToUpgrade.paymentPeriodicity
        )
      );
    }
  }, [selectedMemberPlan, setValue, subscriptionToUpgrade.paymentPeriodicity]);

  useEffect(() => {
    if (
      selectedPaymentMethodId &&
      !allPaymentMethods?.find(({ id }) => id === selectedPaymentMethodId)
    ) {
      resetField('paymentMethodId');
    }
  }, [resetField, allPaymentMethods, selectedPaymentMethodId]);

  useEffect(() => {
    if (goodieId && !availableGoodies.some(({ id }) => id === goodieId)) {
      setValue('goodieId', null);
    }
  }, [availableGoodies, goodieId, setValue]);

  useEffect(() => {
    onSelect(selectedMemberPlan?.id, discountCode ?? undefined);
  }, [selectedMemberPlan?.id, discountCode, onSelect]);

  const periodPriceRange =
    selectedMemberPlan ?
      getPeriodPriceRange(
        selectedMemberPlan,
        subscriptionToUpgrade.paymentPeriodicity
      )
    : null;

  const hasFixedPrice =
    !!periodPriceRange &&
    periodPriceRange.amountMax != null &&
    periodPriceRange.amountMin === periodPriceRange.amountMax;

  const shouldHidePaymentAmount =
    hasFixedPrice ||
    (selectedLayout ? isFixedAmountLayout(selectedLayout) : !periodPriceRange);

  const amountPerMonthMin =
    periodPriceRange ?
      monthlyAmountFromPeriodAmount(
        periodPriceRange.amountMin,
        subscriptionToUpgrade.paymentPeriodicity
      )
    : 500;
  const amountPerMonthMax =
    periodPriceRange?.amountMax != null ?
      monthlyAmountFromPeriodAmount(
        periodPriceRange.amountMax,
        subscriptionToUpgrade.paymentPeriodicity
      )
    : undefined;
  const amountPerMonthTarget =
    periodPriceRange?.amountTarget != null ?
      monthlyAmountFromPeriodAmount(
        periodPriceRange.amountTarget,
        subscriptionToUpgrade.paymentPeriodicity
      )
    : undefined;

  return (
    <FormProvider {...form}>
      <SubscribeWrapper
        className={className}
        onSubmit={onSubmit}
        noValidate
      >
        <UpgradeInformation>
          <H5 gutterBottom>{t('subscribe.upgrade.infoTitle')}</H5>

          <Paragraph gutterBottom={false}>
            <Trans
              i18nKey="subscribe.upgrade.info"
              values={{
                oldMemberPlan: subscriptionToUpgrade.memberPlan.name,
                newMemberPlan: selectedMemberPlan?.name,
                discount: formatCurrency(
                  (upgradeInfo.data?.upgradeUserSubscriptionInfo
                    .discountAmount ?? 0) / 100,
                  selectedMemberPlan?.currency ?? Currency.Chf,
                  locale
                ),
              }}
              components={{
                bold: <strong />,
              }}
            />
          </Paragraph>
        </UpgradeInformation>

        <SubscribeSection area="memberPlans">
          {giftCodeRedemptionUrl ?
            <SubscribeMemberPlansHeading>
              {availableMemberplans.length > 1 && (
                <H5 component="h2">{t('subscribe.chooseSubscription')}</H5>
              )}

              <Link href={giftCodeRedemptionUrl}>
                {giftCodeRedemptionText ||
                  t('subscribe.giftCodeRedemption.link')}
              </Link>
            </SubscribeMemberPlansHeading>
          : availableMemberplans.length > 1 && (
              <H5 component="h2">{t('subscribe.chooseSubscription')}</H5>
            )
          }

          <Controller
            name={'memberPlanId'}
            control={control}
            render={({ field }) => (
              <MemberPlanPicker
                {...field}
                onChange={memberPlanId => field.onChange(memberPlanId)}
                memberPlans={availableMemberplans}
                memberPlanRenderSettings={memberPlanRenderSettings}
                amount={watchedMonthlyAmount}
                onAmountChange={monthlyAmount =>
                  setValue<'monthlyAmount'>('monthlyAmount', monthlyAmount)
                }
              />
            )}
          />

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
              defaultValue={0}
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
                      donate={!!donate?.(selectedMemberPlan) || isDonation}
                      amountPerMonthMin={amountPerMonthMin}
                      amountPerMonthMax={amountPerMonthMax}
                      amountPerMonthTarget={amountPerMonthTarget}
                      currency={selectedMemberPlan?.currency ?? Currency.Chf}
                      paymentPeriodicity={
                        subscriptionToUpgrade.paymentPeriodicity
                      }
                      presetAmounts={getAmountPickerValues(
                        selectedLayout,
                        subscriptionToUpgrade.paymentPeriodicity
                      )}
                      showInput={showsAmountInput(selectedLayout)}
                    />
                  )}

                  {isAmountSliderLayout(selectedLayout) && (
                    <PaymentAmountSlider
                      {...field}
                      error={error}
                      donate={!!donate?.(selectedMemberPlan) || isDonation}
                      amountPerMonthMin={amountPerMonthMin}
                      amountPerMonthMax={amountPerMonthMax}
                      amountPerMonthTarget={amountPerMonthTarget}
                      currency={selectedMemberPlan?.currency ?? Currency.Chf}
                      showInput={showsAmountInput(selectedLayout)}
                    />
                  )}
                </SubscribeAmount>
              )}
            />
          )}
        </SubscribeSection>

        <SubscribeSection area="paymentPeriodicity">
          {allPaymentMethods.length > 1 && (
            <H5 component="h2">{t('subscribe.choosePaymentMethod')}</H5>
          )}

          <SubscribePayment>
            <Controller
              name={'paymentMethodId'}
              control={control}
              defaultValue={
                availableMemberplans[0]?.availablePaymentMethods[0]
                  ?.paymentMethods[0]?.id
              }
              render={({ field }) => (
                <PaymentMethodPicker
                  {...field}
                  onChange={paymentMethodId => field.onChange(paymentMethodId)}
                  paymentMethods={allPaymentMethods}
                />
              )}
            />
          </SubscribePayment>
        </SubscribeSection>

        {showGoodies && !hideGoodieForExistingGoodie && (
          <SubscribeNarrowSection area="goodie">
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
          </SubscribeNarrowSection>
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

                    {!!upgradeInfo.data?.upgradeUserSubscriptionInfo
                      .discountPercent && (
                      <Alert
                        severity="success"
                        icon={<MdCheck />}
                      >
                        {t('subscribe.discountCode.discountApplied', {
                          discountPercent:
                            upgradeInfo.data.upgradeUserSubscriptionInfo
                              .discountPercent * 100,
                        })}
                      </Alert>
                    )}

                    {upgradeInfo.data?.upgradeUserSubscriptionInfo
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
              defaultValue={false}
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
            disabled={loading}
            loading={loading}
            type="submit"
          >
            {upgradeText}
          </SubscribeButton>

          <SubscribeContinuation>{continuationText}</SubscribeContinuation>

          {termsOfServiceUrl ?
            <Link
              underline={'hover'}
              href={termsOfServiceUrl}
            >
              <SubscribeCancelable>
                {t('subscribe.cancellable')}
              </SubscribeCancelable>
            </Link>
          : <SubscribeCancelable>
              {t('subscribe.cancellable')}
            </SubscribeCancelable>
          }
        </SubscribeNarrowSection>
      </SubscribeWrapper>
    </FormProvider>
  );
};
