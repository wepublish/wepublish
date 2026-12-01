import styled from '@emotion/styled';
import { useQuery } from '@apollo/client/react';
import {
  FullMyGiftCodeFragment,
  GiftCodeStatus,
  MyGiftCodesDocument,
} from '@wepublish/website/api';
import { useWebsiteBuilder } from '@wepublish/website/builder';
import { useTranslation } from 'react-i18next';
import {
  MdCardGiftcard,
  MdEventAvailable,
  MdOutlinePayments,
  MdPerson,
} from 'react-icons/md';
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

const isOpen = ({ status }: FullMyGiftCodeFragment) =>
  status === GiftCodeStatus.Ordered || status === GiftCodeStatus.Issued;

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
}: FullMyGiftCodeFragment) => {
  const {
    elements: { H6 },
    date,
  } = useWebsiteBuilder();
  const { t } = useTranslation();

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
      </SubscriptionListItemContent>
    </SubscriptionListItemWrapper>
  );
};
