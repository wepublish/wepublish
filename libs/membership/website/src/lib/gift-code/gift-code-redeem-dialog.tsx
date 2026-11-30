import styled from '@emotion/styled';
import { Dialog, DialogContent, IconButton } from '@mui/material';
import { useWebsiteBuilder } from '@wepublish/website/builder';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { MdCardGiftcard, MdClose } from 'react-icons/md';
import { GiftCodeRedeemContainer } from './gift-code-redeem-container';

export const GiftCodeRedeemDialogHeader = styled('div')`
  display: grid;
  place-items: center;
  height: ${({ theme }) => theme.spacing(15)};
  background-color: ${({ theme }) => theme.palette.primary.main};
  color: ${({ theme }) => theme.palette.primary.contrastText};
  font-size: ${({ theme }) => theme.spacing(8)};
`;

export const GiftCodeRedeemDialogClose = styled(IconButton)`
  position: absolute;
  top: ${({ theme }) => theme.spacing(1)};
  right: ${({ theme }) => theme.spacing(1)};
  color: ${({ theme }) => theme.palette.primary.contrastText};
`;

export const GiftCodeRedeemDialogContent = styled(DialogContent)`
  display: grid;
  gap: ${({ theme }) => theme.spacing(2)};
  padding: ${({ theme }) => theme.spacing(3)};
`;

export type GiftCodeRedeemDialogProps = {
  open: boolean;
  onClose: () => void;
  onRedeemed?: () => void;
  className?: string;
};

export const GiftCodeRedeemDialog = ({
  open,
  onClose,
  onRedeemed,
  className,
}: GiftCodeRedeemDialogProps) => {
  const {
    elements: { H5, Paragraph },
  } = useWebsiteBuilder();
  const { t } = useTranslation();
  const titleId = useId();

  return (
    <Dialog
      className={className}
      open={open}
      onClose={onClose}
      aria-labelledby={titleId}
      fullWidth
      maxWidth="xs"
    >
      <GiftCodeRedeemDialogHeader aria-hidden>
        <MdCardGiftcard />
      </GiftCodeRedeemDialogHeader>

      <GiftCodeRedeemDialogClose
        onClick={onClose}
        aria-label={t('giftCode.redeem.close')}
      >
        <MdClose />
      </GiftCodeRedeemDialogClose>

      <GiftCodeRedeemDialogContent>
        <H5
          id={titleId}
          component="h2"
        >
          {t('giftCode.redeem.title')}
        </H5>

        <Paragraph gutterBottom={false}>{t('giftCode.redeem.intro')}</Paragraph>

        <GiftCodeRedeemContainer
          fields={[]}
          onRedeemed={onRedeemed}
        />
      </GiftCodeRedeemDialogContent>
    </Dialog>
  );
};
