import styled from '@emotion/styled';
import { useQuery } from '@apollo/client/react';
import {
  FullMyGiftCodeFragment,
  GiftCodeStatus,
  MyGiftCodesDocument,
} from '@wepublish/website/api';
import {
  Modal,
  useAsyncAction,
  useWebsiteBuilder,
} from '@wepublish/website/builder';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  MdBlock,
  MdCardGiftcard,
  MdEventAvailable,
  MdEventBusy,
  MdOutlinePayments,
  MdPerson,
} from 'react-icons/md';
import { isBexioMethod, isSepaMethod } from '../invoice-list/invoice-list';
import { SubscriptionListItemActions } from '../subscription-list/subscription-actions';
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

export const isOpenGiftCode = ({ status, paid }: FullMyGiftCodeFragment) =>
  status === GiftCodeStatus.Ordered ||
  status === GiftCodeStatus.Issued ||
  (status === GiftCodeStatus.Redeemed && paid === false);

export const isPastGiftCode = (giftCode: FullMyGiftCodeFragment) =>
  !isOpenGiftCode(giftCode);

export const useMyGiftCodes = (
  filter: (giftCode: FullMyGiftCodeFragment) => boolean,
  skip = false
) => {
  const { data } = useQuery(MyGiftCodesDocument, { skip });

  return (data?.myGiftCodes ?? []).filter(filter);
};

export const useOpenGiftCodes = (skip = false) =>
  useMyGiftCodes(isOpenGiftCode, skip);

export const GiftCodeListItem = ({
  offer,
  code,
  paid,
  recipientName,
  expiresAt,
  status,
  redeemedAt,
  paymentMethod,
  onPay,
  onCancel,
}: FullMyGiftCodeFragment & {
  onPay?: () => Promise<void>;
  onCancel?: () => Promise<void>;
}) => {
  const {
    elements: { H6, Alert, Button },
    date,
  } = useWebsiteBuilder();
  const { t } = useTranslation();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<Error>();
  const callAction = useAsyncAction(setLoading, setError);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const showPay =
    !paid &&
    !!onPay &&
    !isSepaMethod(paymentMethod) &&
    !isBexioMethod(paymentMethod);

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

          {status === GiftCodeStatus.Canceled && (
            <SubscriptionListItemMetaItem>
              <MdBlock />
              <span>{t('giftCode.profile.canceled')}</span>
            </SubscriptionListItemMetaItem>
          )}

          {status === GiftCodeStatus.Expired && (
            <SubscriptionListItemMetaItem>
              <MdEventBusy />
              <span>{t('giftCode.profile.expired')}</span>
            </SubscriptionListItemMetaItem>
          )}

          {!paid && status !== GiftCodeStatus.Canceled && (
            <SubscriptionListItemMetaItem>
              <MdOutlinePayments />
              <span>{t('giftCode.profile.unpaid')}</span>
            </SubscriptionListItemMetaItem>
          )}

          {(code || status !== GiftCodeStatus.Canceled) && (
            <SubscriptionListItemMetaItem>
              <MdCardGiftcard />
              {code ?
                <GiftCodeListCode>{code}</GiftCodeListCode>
              : <span>{t('giftCode.profile.codeAfterPayment')}</span>}
            </SubscriptionListItemMetaItem>
          )}

          {redeemedAt && (
            <SubscriptionListItemMetaItem>
              <MdEventAvailable />
              <span>
                {t('giftCode.profile.redeemedAt', {
                  date: date.format(new Date(redeemedAt)),
                })}
              </span>
            </SubscriptionListItemMetaItem>
          )}

          {code && !redeemedAt && status !== GiftCodeStatus.Expired && (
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

        {(showPay || onCancel) && (
          <SubscriptionListItemActions>
            {onCancel && (
              <Button
                variant="text"
                color="secondary"
                onClick={() => setConfirmCancel(true)}
                disabled={loading}
              >
                {t('giftCode.profile.cancel')}
              </Button>
            )}

            {showPay && (
              <Button
                onClick={callAction(onPay)}
                disabled={loading}
              >
                {t('invoice.payNow')}
              </Button>
            )}
          </SubscriptionListItemActions>
        )}
      </SubscriptionListItemContent>

      {onCancel && (
        <Modal
          open={confirmCancel}
          onSubmit={async () => {
            setConfirmCancel(false);
            await callAction(onCancel)();
          }}
          onCancel={() => setConfirmCancel(false)}
          submitText={t('giftCode.profile.cancel')}
          cancelText={t('user.cancel')}
          title={t('giftCode.profile.cancelTitle')}
        >
          {t('giftCode.profile.cancelConfirmation')}
        </Modal>
      )}
    </SubscriptionListItemWrapper>
  );
};
