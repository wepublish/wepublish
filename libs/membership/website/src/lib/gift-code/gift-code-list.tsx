import styled from '@emotion/styled';
import { useQuery } from '@apollo/client/react';
import {
  FullMyGiftCodeFragment,
  GiftCodeStatus,
  MyGiftCodesDocument,
} from '@wepublish/website/api';
import { useAsyncAction, useWebsiteBuilder } from '@wepublish/website/builder';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  MdCardGiftcard,
  MdEventAvailable,
  MdOutlinePayments,
  MdPerson,
} from 'react-icons/md';
import { isBexioMethod, isSepaMethod } from '../invoice-list/invoice-list';
import {
  SubscriptionListItemContent,
  SubscriptionListItemMeta,
  SubscriptionListItemMetaItem,
  SubscriptionListItemWrapper,
} from '../subscription-list/subscription-list-item';

export const GiftCodeListCode = styled('strong')`
  font-family: monospace;
  letter-spacing: 0.1em;
`;

const isOpen = ({ status, paid }: FullMyGiftCodeFragment) =>
  status === GiftCodeStatus.Ordered ||
  status === GiftCodeStatus.Issued ||
  (status === GiftCodeStatus.Redeemed && paid === false);

export const useOpenGiftCodes = (skip = false) => {
  const { data } = useQuery(MyGiftCodesDocument, { skip });

  return (data?.myGiftCodes ?? []).filter(isOpen);
};

export const GiftCodeListItem = ({
  offer,
  code,
  paid,
  recipientName,
  expiresAt,
  paymentMethod,
  onPay,
}: FullMyGiftCodeFragment & { onPay?: () => Promise<void> }) => {
  const {
    elements: { H6, Alert, Button },
    date,
  } = useWebsiteBuilder();
  const { t } = useTranslation();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<Error>();
  const callAction = useAsyncAction(setLoading, setError);

  return (
    <SubscriptionListItemWrapper>
      <SubscriptionListItemContent>
        <H6>{offer.name}</H6>

        <SubscriptionListItemMeta>
          {recipientName && (
            <SubscriptionListItemMetaItem>
              <MdPerson />
              <span>
                {t('giftCode.profile.forRecipient', { name: recipientName })}
              </span>
            </SubscriptionListItemMetaItem>
          )}

          {!paid && (
            <SubscriptionListItemMetaItem>
              <MdOutlinePayments />
              <span>{t('giftCode.profile.unpaid')}</span>
            </SubscriptionListItemMetaItem>
          )}

          <SubscriptionListItemMetaItem>
            <MdCardGiftcard />
            {code ?
              <GiftCodeListCode>{code}</GiftCodeListCode>
            : <span>{t('giftCode.profile.codeAfterPayment')}</span>}
          </SubscriptionListItemMetaItem>

          {code && (
            <SubscriptionListItemMetaItem>
              <MdEventAvailable />
              <span>
                {expiresAt ?
                  t('giftCode.profile.redeemableUntil', {
                    date: date.format(new Date(expiresAt)),
                  })
                : t('giftCode.profile.redeemableAnytime')}
              </span>
            </SubscriptionListItemMetaItem>
          )}
        </SubscriptionListItemMeta>

        {error && <Alert severity="error">{error.message}</Alert>}

        {!paid && isSepaMethod(paymentMethod) && (
          <Alert severity="warning">{t('invoice.sepaWarning')}</Alert>
        )}

        {!paid && isBexioMethod(paymentMethod) && (
          <Alert severity="warning">{t('invoice.bexioWarning')}</Alert>
        )}

        {!paid &&
          onPay &&
          !isSepaMethod(paymentMethod) &&
          !isBexioMethod(paymentMethod) && (
            <Button
              onClick={callAction(onPay)}
              disabled={loading}
            >
              {t('invoice.payNow')}
            </Button>
          )}
      </SubscriptionListItemContent>
    </SubscriptionListItemWrapper>
  );
};
