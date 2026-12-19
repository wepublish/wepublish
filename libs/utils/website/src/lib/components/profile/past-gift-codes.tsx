import styled from '@emotion/styled';
import { ContentWrapper } from '@wepublish/content/website';
import {
  GiftCodeListItem,
  isPastGiftCode,
  useMyGiftCodes,
} from '@wepublish/membership/website';
import { Link } from '@wepublish/website/builder';
import { useTranslation } from 'react-i18next';

const PastGiftCodesWrapper = styled(ContentWrapper)`
  display: grid;
  gap: ${({ theme }) => theme.spacing(2)};
  grid-template-columns: minmax(max-content, 500px);
  justify-content: center;
`;

export function PastGiftCodes() {
  const { t } = useTranslation();
  const giftCodes = useMyGiftCodes(isPastGiftCode);

  return (
    <PastGiftCodesWrapper>
      <h1>{t('giftCode.profile.past')}</h1>

      {giftCodes.map(giftCode => (
        <GiftCodeListItem
          key={giftCode.id}
          {...giftCode}
        />
      ))}

      <Link href="/profile">{t('navbar.backToProfile')}</Link>
    </PastGiftCodesWrapper>
  );
}
