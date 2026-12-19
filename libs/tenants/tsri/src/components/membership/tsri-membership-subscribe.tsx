import styled from '@emotion/styled';
import { lighten } from '@mui/material';
import { UserFormWrapper } from '@wepublish/authentication/website';
import {
  hasBlockStyle,
  isSubscribeBlock,
  SubscribeBlock,
} from '@wepublish/block-content/website';
import {
  formatPeriodUnit,
  isFixedAmountLayout,
  PeriodicityPicker,
  Subscribe,
  SubscribeButton,
  SubscribeCancelable,
  SubscribePayment,
  TransactionFee,
  TransactionFeeIcon,
} from '@wepublish/membership/website';
import {
  FullBlockFragment,
  SubscribeBlockRenderLayout,
  SubscribePeriodicityDisplay,
} from '@wepublish/website/api';
import {
  BuilderRouterContext,
  BuilderSubscribeBlockProps,
  BuilderSubscribeProps,
  BuilderSubscribeSummaryProps,
  SubscribeArea,
  useWebsiteBuilder,
  WebsiteBuilderProvider,
} from '@wepublish/website/builder';
import { allPass } from 'ramda';
import { useContext, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MdCheck, MdFavorite } from 'react-icons/md';

import { TsriMembershipCustomAmountContext } from './tsri-membership-custom-amount';
import { TsriMembershipPlanItem } from './tsri-membership-plan-item';
import { TsriMembershipPlanPicker } from './tsri-membership-plan-picker';
import { formatMembershipPrice } from './tsri-membership-price';
import { TsriSubscribeType } from './tsri-subscribe-type';

export const isTsriMembershipSubscribe = (
  block: Partial<Pick<FullBlockFragment, '__typename'>>
): block is BuilderSubscribeBlockProps =>
  allPass([hasBlockStyle(TsriSubscribeType.Membership), isSubscribeBlock])(
    block
  );

const AMOUNT_HIDDEN: readonly SubscribeArea[] = ['monthlyAmount'];
const NOTHING_HIDDEN: readonly SubscribeArea[] = [];

export const TsriMembershipWrapper = styled('div')`
  --tsri-membership-box: ${({ theme }) =>
    lighten(theme.palette.primary.light, 0.6)};
  --tsri-membership-box-width: 560px;
  display: grid;
  align-content: start;
`;

export const TsriMembershipSubscribeBlock = styled(SubscribeBlock)`
  row-gap: 0;

  [data-area='periodicity'] {
    margin-bottom: ${({ theme }) => theme.spacing(2)};
  }

  [data-area='memberPlans'],
  [data-area='monthlyAmount'] {
    margin-bottom: ${({ theme }) => theme.spacing(5)};
  }

  [data-area='memberPlans'] > h2,
  [data-area='challenge'] > h2 {
    display: none;
  }

  [data-area='monthlyAmount'] {
    justify-self: center;
    width: 100%;
    max-width: var(--tsri-membership-box-width);
  }

  [data-area='summary'],
  [data-area='userForm'],
  [data-area='paymentPeriodicity'],
  [data-area='goodie'],
  [data-area='discountCode'],
  [data-area='challenge'],
  [data-area='transactionFee'],
  [data-area='submit'],
  & > :not([data-area]) {
    justify-self: center;
    width: 100%;
    max-width: var(--tsri-membership-box-width);
    padding: ${({ theme }) => theme.spacing(1, 2)};
    background-color: var(--tsri-membership-box);
  }

  [data-area='summary'] {
    padding-top: ${({ theme }) => theme.spacing(2.5)};
    padding-bottom: ${({ theme }) => theme.spacing(2)};
    border-radius: ${({ theme }) => theme.spacing(0.5, 0.5, 0, 0)};
  }

  ${UserFormWrapper} {
    gap: ${({ theme }) => theme.spacing(1)};
  }

  ${UserFormWrapper} > :has(input[name='email']) {
    grid-column: 1 / -1;
  }

  .MuiInputBase-root,
  .MuiInputLabel-root {
    font-size: 1rem;
  }

  .MuiOutlinedInput-root {
    border-radius: 999px;
    background-color: ${({ theme }) => theme.palette.common.white};
  }

  .MuiOutlinedInput-input {
    padding: ${({ theme }) => theme.spacing(0.75, 2)};
  }

  .MuiInputLabel-root {
    line-height: 1.5;
  }

  .MuiInputLabel-root:not(.MuiInputLabel-shrink) {
    transform: translate(
        ${({ theme }) => theme.spacing(2)},
        ${({ theme }) => theme.spacing(0.75)}
      )
      scale(1);
  }

  .MuiOutlinedInput-notchedOutline {
    border-color: ${({ theme }) => theme.palette.common.black};
  }

  ${SubscribePayment} > .MuiFormControl-root {
    margin-left: ${({ theme }) => theme.spacing(2)};
  }

  ${SubscribePayment} > .MuiFormControlLabel-root {
    flex-basis: 100%;
    align-items: flex-start;
    margin: 0;
  }

  ${SubscribePayment} > .MuiFormControlLabel-root .MuiFormControlLabel-label {
    font-size: 1rem;
    line-height: 1.5;
  }

  /* the box of the checkbox icon starts 3px into it */
  .MuiCheckbox-root {
    padding: 0 9px 0 calc(${({ theme }) => theme.spacing(2)} - 3px);
  }

  .MuiCheckbox-root,
  .MuiCheckbox-root.Mui-checked {
    color: ${({ theme }) => theme.palette.common.black};
  }

  ${SubscribeCancelable} {
    display: none;
  }

  ${SubscribeButton} {
    position: relative;
    justify-self: stretch;
    border-radius: 999px;
    background-color: ${({ theme }) => theme.palette.common.black};
    color: ${({ theme }) => theme.palette.common.white};

    svg {
      position: absolute;
      right: ${({ theme }) => theme.spacing(2.5)};
    }
  }
`;

export const TsriMembershipPeriodicityToggle = styled(PeriodicityPicker)`
  justify-self: center;
  gap: ${({ theme }) => theme.spacing(0.5)};
  padding: ${({ theme }) => theme.spacing(0.5)};
  border: 1px solid ${({ theme }) => theme.palette.common.black};
  border-radius: 999px;
  background-color: ${({ theme }) => theme.palette.primary.light};

  .MuiToggleButton-root {
    margin: 0;
    padding: ${({ theme }) => theme.spacing(0.5, 1.5)};
    border: 0;
    border-radius: 999px;
    color: ${({ theme }) => theme.palette.common.black};
    font-weight: 700;
    font-size: 0.875rem;
    text-transform: none;
    white-space: nowrap;
    hyphens: manual;

    ${({ theme }) => theme.breakpoints.up('sm')} {
      padding: ${({ theme }) => theme.spacing(0.5, 2.5)};
      font-size: 1rem;
    }
  }

  .MuiToggleButton-root.Mui-selected {
    background-color: ${({ theme }) => theme.palette.common.black};
    color: ${({ theme }) => theme.palette.common.white};
  }
`;

export const TsriMembershipTransactionFee = styled(TransactionFee)`
  align-items: flex-start;
  justify-self: stretch;
  max-width: none;
  padding: 0;
  background: none;
  color: inherit;

  ${TransactionFeeIcon} {
    display: none;
  }

  .MuiFormControlLabel-label {
    font-size: 1rem;
    line-height: 1.5;
  }
`;

export const TsriMembershipSummaryText = styled('p')`
  margin: 0;
  font-size: 1rem;
  font-weight: 700;
  text-align: center;
`;

export const TsriMembershipSummary = ({
  memberPlan,
  paymentPeriodicity,
  periodAmount,
  currency,
  className,
}: BuilderSubscribeSummaryProps) => {
  const { t } = useTranslation();
  const {
    meta: { locale },
  } = useWebsiteBuilder();

  if (!memberPlan) {
    return null;
  }

  return (
    <TsriMembershipSummaryText className={className}>
      {t('tsri.membership.summary', {
        memberPlan: memberPlan.name,
        price: formatMembershipPrice(periodAmount, currency, locale),
        unit: formatPeriodUnit(paymentPeriodicity),
      })}
    </TsriMembershipSummaryText>
  );
};

const MembershipSubscribe = (props: BuilderSubscribeProps) => {
  const { t } = useTranslation();

  return (
    <Subscribe
      {...props}
      periodicitiesOfAllPlans
      transactionFeeText={t('tsri.membership.transactionFee')}
      submitText={
        <>
          {t('tsri.membership.submit')}
          <MdFavorite aria-hidden />
        </>
      }
    />
  );
};

export const TsriMembershipBenefits = styled('ul')`
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  justify-self: center;
  gap: ${({ theme }) => theme.spacing(1, 3)};
  width: 100%;
  max-width: var(--tsri-membership-box-width);
  margin: 0;
  padding: ${({ theme }) => theme.spacing(1, 2, 2.5)};
  border-radius: ${({ theme }) => theme.spacing(0, 0, 0.5, 0.5)};
  background-color: var(--tsri-membership-box);
  list-style: none;
  font-size: 0.875rem;

  li {
    display: flex;
    align-items: center;
    gap: ${({ theme }) => theme.spacing(0.5)};
  }
`;

const BENEFITS = ['cancellable', 'securePayment', 'instantAccess'] as const;

const hasOpenPrice = ({
  periodicityPricing,
}: BuilderSubscribeBlockProps['memberPlans'][number]) =>
  periodicityPricing.some(
    ({ amountMin, amountMax }) =>
      amountMax == null || amountMax > (amountMin ?? 0)
  );

/**
 * The cards already show each plan's price, the own amount is the only
 * choice left, so a plan with an open price gets an amount input even when
 * the block shows it with a fixed amount (the default of unconfigured plans).
 */
const withOwnAmount = (
  memberPlans: BuilderSubscribeBlockProps['memberPlans'],
  renderSettings: BuilderSubscribeBlockProps['memberPlanRenderSettings']
) =>
  renderSettings?.map(setting =>
    (
      isFixedAmountLayout(setting.layout) &&
      memberPlans.some(
        memberPlan =>
          memberPlan.id === setting.memberPlanId && hasOpenPrice(memberPlan)
      )
    ) ?
      {
        ...setting,
        layout: {
          __typename: 'SubscribeBlockLayoutSliderConfig' as const,
          type: SubscribeBlockRenderLayout.Slider,
          showInput: true,
        },
      }
    : setting
  );

export const TsriMembershipSubscribe = (props: BuilderSubscribeBlockProps) => {
  const { t } = useTranslation();
  const {
    query: { upgradeSubscriptionId },
  } = useContext(BuilderRouterContext);
  const [open, setOpen] = useState(false);
  const customAmount = useMemo(() => ({ open, setOpen }), [open]);
  const memberPlanRenderSettings = useMemo(
    () => withOwnAmount(props.memberPlans, props.memberPlanRenderSettings),
    [props.memberPlans, props.memberPlanRenderSettings]
  );

  return (
    <TsriMembershipCustomAmountContext value={customAmount}>
      <WebsiteBuilderProvider
        Subscribe={MembershipSubscribe}
        MemberPlanPicker={TsriMembershipPlanPicker}
        MemberPlanItem={TsriMembershipPlanItem}
        PeriodicityPicker={TsriMembershipPeriodicityToggle}
        SubscribeSummary={TsriMembershipSummary}
        TransactionFee={TsriMembershipTransactionFee}
      >
        <TsriMembershipWrapper className={props.className}>
          <TsriMembershipSubscribeBlock
            {...props}
            className={undefined}
            memberPlanRenderSettings={memberPlanRenderSettings}
            periodicityDisplay={SubscribePeriodicityDisplay.Toggle}
            hiddenAreas={open ? NOTHING_HIDDEN : AMOUNT_HIDDEN}
          />

          {!upgradeSubscriptionId && (
            <TsriMembershipBenefits
              aria-label={t('tsri.membership.benefits.label')}
            >
              {BENEFITS.map(benefit => (
                <li key={benefit}>
                  <MdCheck aria-hidden />
                  {t(`tsri.membership.benefits.${benefit}`)}
                </li>
              ))}
            </TsriMembershipBenefits>
          )}
        </TsriMembershipWrapper>
      </WebsiteBuilderProvider>
    </TsriMembershipCustomAmountContext>
  );
};
