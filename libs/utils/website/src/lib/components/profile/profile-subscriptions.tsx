import { useApolloClient, useMutation, useQuery } from '@apollo/client/react';
import styled from '@emotion/styled';
import { css } from '@mui/material';
import {
  GiftCodeListItem,
  GiftCodeRedeemDialog,
  InvoiceListContainer,
  InvoiceListItemWrapper,
  SubscriptionHistory,
  SubscriptionListContainer,
  SubscriptionListItemContent,
  SubscriptionListItemWrapper,
  isSubscriptionActive,
  isSubscriptionDeactivated,
  isPastGiftCode,
  useHasUnpaidInvoices,
  useMyGiftCodes,
  useOpenGiftCodes,
} from '@wepublish/membership/website';
import {
  CancelMyGiftCodeDocument,
  FullInvoiceFragment,
  FullMyGiftCodeFragment,
  GiftCodeStatus,
  InvoicesDocument,
  FullSubscriptionFragment,
  MyGiftCodesDocument,
  ProductType,
  SubscriptionsDocument,
} from '@wepublish/website/api';
import {
  BuilderSubscriptionListProps,
  Button,
  Link,
  useWebsiteBuilder,
} from '@wepublish/website/builder';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PaymentForm, usePayGiftCode } from '@wepublish/payment/website';
import { useWebsiteFeature } from '../../use-website-feature';

const SubscriptionsWrapper = styled('div')`
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: ${({ theme }) => theme.spacing(3)};

  ${({ theme }) => css`
    ${theme.breakpoints.up('md')} {
      flex-wrap: nowrap;
      gap: ${theme.spacing(10)};
    }
  `}
`;
const SubscriptionListWrapper = styled('div')`
  display: flex;
  flex-flow: column;
  width: 100%;
  gap: ${({ theme }) => theme.spacing(2)};

  ${({ theme }) => css`
    ${theme.breakpoints.up('md')} {
      width: 50%;
    }
  `}
`;

const UnpaidInvoiceListContainer = styled(InvoiceListContainer)`
  ${InvoiceListItemWrapper} {
    border-width: 4px;
    border-color: ${({ theme }) => theme.palette.error.main};
  }
`;

const DeactivatedSubscriptions = styled('div')`
  display: grid;
  justify-content: center;
`;

// the full width: the profile form's is too narrow for eight columns
const SubscriptionHistoryWrapper = styled('div')`
  display: grid;
  gap: ${({ theme }) => theme.spacing(2)};
`;

/** The donations below the subscriptions, under their own heading. */
const SubscriptionHistorySection = styled('section')`
  display: grid;
  gap: ${({ theme }) => theme.spacing(2)};
`;

const ofType =
  (type: ProductType) => (subscriptions: FullSubscriptionFragment[]) =>
    subscriptions.filter(
      subscription => subscription.memberPlan.productType === type
    );
const onlySubscriptions = ofType(ProductType.Subscription);
const onlyDonations = ofType(ProductType.Donation);

const DonationHistory = (props: BuilderSubscriptionListProps) => (
  <SubscriptionHistory
    {...props}
    type={ProductType.Donation}
  />
);

export function ProfileSubscriptions({
  className,
  subscribeAnotherUrl = '/mitmachen',
}: {
  className?: string;
  subscribeAnotherUrl?: string;
}) {
  const {
    elements: { H4 },
  } = useWebsiteBuilder();
  const { t } = useTranslation();
  const showHistory = useWebsiteFeature('profile-subscription-history');
  const giftCodes = useWebsiteFeature('gift-codes');
  const openGiftCodes = useOpenGiftCodes(!giftCodes);
  const pastGiftCodes = useMyGiftCodes(isPastGiftCode, !giftCodes);
  const [redeemOpen, setRedeemOpen] = useState(false);
  const client = useApolloClient();

  const { data: subscriptonData } = useQuery(SubscriptionsDocument, {
    fetchPolicy: 'cache-only',
  });

  const hasDeactivatedSubscriptions = subscriptonData?.userSubscriptions.some(
    isSubscriptionDeactivated
  );
  const hasActiveSubscriptions = subscriptonData?.userSubscriptions.some(
    subscription =>
      isSubscriptionActive(subscription) &&
      subscription.memberPlan.productType === ProductType.Subscription
  );
  const hasDonations = subscriptonData?.userSubscriptions.some(
    subscription => subscription.memberPlan.productType === ProductType.Donation
  );
  const hasActiveDonations = subscriptonData?.userSubscriptions.some(
    subscription =>
      isSubscriptionActive(subscription) &&
      subscription.memberPlan.productType === ProductType.Donation
  );

  const shownInvoice = useCallback(
    (invoice: FullInvoiceFragment) => !!invoice.subscription || !giftCodes,
    [giftCodes]
  );
  const hasUnpaidInvoices = useHasUnpaidInvoices({ filter: shownInvoice });
  const [payGiftCode, giftCodeRedirectPages, giftCodeStripeClientSecret] =
    usePayGiftCode();

  const [cancelGiftCode] = useMutation(CancelMyGiftCodeDocument);

  const cancelOf = ({ id, paid, status }: FullMyGiftCodeFragment) =>
    paid === false && status !== GiftCodeStatus.Redeemed ?
      async () => {
        const { error } = await cancelGiftCode({ variables: { id } });

        if (error) {
          throw error;
        }

        await Promise.all([
          client.query({
            query: MyGiftCodesDocument,
            fetchPolicy: 'network-only',
          }),
          client.query({
            query: InvoicesDocument,
            fetchPolicy: 'network-only',
          }),
        ]);
      }
    : undefined;

  const payWith = ({
    id,
    offer: { paymentMethods },
    paymentMethod,
  }: FullMyGiftCodeFragment) => {
    const method =
      paymentMethods.find(({ id }) => id === paymentMethod?.id) ??
      paymentMethods[0];

    return method ?
        async () => {
          const { error } = await payGiftCode(
            t('giftCode.profile.paymentThanks'),
            { id, paymentMethodId: method.id }
          );

          if (error) {
            throw error;
          }
        }
      : undefined;
  };

  if (showHistory) {
    return (
      <SubscriptionHistoryWrapper className={className}>
        <H4 component={'h1'}>
          {t('subscriptionHistory.title', { type: ProductType.Subscription })}
        </H4>

        <SubscriptionListContainer
          filter={onlySubscriptions}
          List={SubscriptionHistory}
        />

        {/* the same history, ended ones included */}
        {hasDonations && (
          <SubscriptionHistorySection>
            <H4 component={'h2'}>
              {t('subscriptionHistory.title', { type: ProductType.Donation })}
            </H4>

            <SubscriptionListContainer
              filter={onlyDonations}
              List={DonationHistory}
            />
          </SubscriptionHistorySection>
        )}
      </SubscriptionHistoryWrapper>
    );
  }

  return (
    <SubscriptionsWrapper className={className}>
      {hasUnpaidInvoices && (
        <SubscriptionListWrapper>
          <H4 component={'h1'}>{t('invoice.openInvoices')}</H4>

          <UnpaidInvoiceListContainer
            filter={invoices =>
              invoices.filter(
                invoice =>
                  shownInvoice(invoice) &&
                  !invoice.canceledAt &&
                  !invoice.paidAt
              )
            }
          />
        </SubscriptionListWrapper>
      )}

      <SubscriptionListWrapper>
        <H4 component={'h1'}>
          {t('user.activeSubscriptions', {
            type: ProductType.Subscription,
          })}
        </H4>

        <SubscriptionListContainer
          filter={subscriptions =>
            subscriptions.filter(
              subscription =>
                isSubscriptionActive(subscription) &&
                subscription.memberPlan.productType === ProductType.Subscription
            )
          }
        />

        {hasActiveDonations && (
          <>
            <H4 component={'h2'}>
              {t('user.activeSubscriptions', {
                type: ProductType.Donation,
              })}
            </H4>

            <SubscriptionListContainer
              filter={subscriptions =>
                subscriptions.filter(
                  subscription =>
                    isSubscriptionActive(subscription) &&
                    subscription.memberPlan.productType === ProductType.Donation
                )
              }
            />
          </>
        )}

        {(hasActiveSubscriptions || giftCodes) && (
          <SubscriptionListItemWrapper>
            <SubscriptionListItemContent>
              {hasActiveSubscriptions && (
                <Button
                  LinkComponent={Link}
                  href={subscribeAnotherUrl}
                >
                  {t('user.subscribeAnother')}
                </Button>
              )}

              {giftCodes && (
                <Button
                  variant="outlined"
                  color="secondary"
                  onClick={() => setRedeemOpen(true)}
                >
                  {t('giftCode.redeem.open')}
                </Button>
              )}
            </SubscriptionListItemContent>
          </SubscriptionListItemWrapper>
        )}

        {giftCodes && !!openGiftCodes.length && (
          <>
            <PaymentForm
              stripeClientSecret={giftCodeStripeClientSecret}
              redirectPages={giftCodeRedirectPages}
            />

            <H4 component={'h2'}>{t('giftCode.profile.title')}</H4>

            {openGiftCodes.map(giftCode => (
              <GiftCodeListItem
                key={giftCode.id}
                {...giftCode}
                onPay={payWith(giftCode)}
                onCancel={cancelOf(giftCode)}
              />
            ))}
          </>
        )}

        {giftCodes && !!pastGiftCodes.length && (
          <DeactivatedSubscriptions>
            <Link href="/profile/gift-codes">
              {t('giftCode.profile.showPast')}
            </Link>
          </DeactivatedSubscriptions>
        )}

        {giftCodes && (
          <GiftCodeRedeemDialog
            open={redeemOpen}
            onClose={() => setRedeemOpen(false)}
            onRedeemed={() =>
              Promise.all([
                client.query({
                  query: SubscriptionsDocument,
                  fetchPolicy: 'network-only',
                }),
                client.query({
                  query: MyGiftCodesDocument,
                  fetchPolicy: 'network-only',
                }),
              ])
            }
          />
        )}

        {hasDeactivatedSubscriptions && (
          <DeactivatedSubscriptions>
            <Link href="/profile/subscription/deactivated">
              {t('user.viewCancelledSubscriptions')}
            </Link>
          </DeactivatedSubscriptions>
        )}
      </SubscriptionListWrapper>
    </SubscriptionsWrapper>
  );
}
