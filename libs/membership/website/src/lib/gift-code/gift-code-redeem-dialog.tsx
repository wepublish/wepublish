import styled from '@emotion/styled';
import { Dialog, DialogContent, IconButton, useTheme } from '@mui/material';
import { useWebsiteBuilder } from '@wepublish/website/builder';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { MdClose } from 'react-icons/md';
import { GiftCodeRedeemContainer } from './gift-code-redeem-container';

export const GiftCodeRedeemDialogHeader = styled('div')`
  display: grid;
  place-items: center;
  height: ${({ theme }) => theme.spacing(15)};
  background-color: ${({ theme }) => theme.palette.primary.main};

  svg {
    width: ${({ theme }) => theme.spacing(15)};
    height: ${({ theme }) => theme.spacing(11.25)};
  }
`;

const GiftBox = () => {
  const { palette } = useTheme();

  return (
    <svg viewBox="0 0 120 90">
      <rect
        x="22"
        y="36"
        width="76"
        height="48"
        rx="3"
        fill={palette.background.paper}
      />
      <rect
        x="16"
        y="24"
        width="88"
        height="16"
        rx="3"
        fill={palette.secondary.main}
      />
      <rect
        x="54"
        y="24"
        width="12"
        height="60"
        fill={palette.accent.main}
      />
      <path
        d="M60 24c-8-16-30-16-24-3 3 6 15 3 24 3zm0 0c8-16 30-16 24-3-3 6-15 3-24 3z"
        fill="none"
        stroke={palette.secondary.main}
        strokeWidth="4"
      />
    </svg>
  );
};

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
        <GiftBox />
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
