import {
  BuilderRouterContext,
  useWebsiteBuilder,
} from '@wepublish/website/builder';
import { useContext } from 'react';
import { useTranslation } from 'react-i18next';

export const GiftCodePurchasedAlert = ({
  className,
}: {
  className?: string;
}) => {
  const {
    elements: { Alert },
  } = useWebsiteBuilder();
  const { t } = useTranslation();
  const { asPath } = useContext(BuilderRouterContext);

  const purchased =
    new URLSearchParams(asPath.split('?')[1]).get('giftCode') === 'purchased';

  if (!purchased) {
    return null;
  }

  return (
    <Alert
      className={className}
      severity="success"
    >
      {t('giftCode.purchase.success')}
    </Alert>
  );
};
