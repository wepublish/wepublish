import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
} from '@mui/material';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';

export type PrivacyModeDialogProps = {
  readonly open: boolean;
  readonly texts: 'mcpClients.privacy' | 'mcpConsent.privacy';
  readonly note?: string;
  readonly busy?: boolean;
  readonly onKeep: () => void;
  readonly onSwitchOff: () => void;
};

export function PrivacyModeDialog({
  open,
  texts,
  note,
  busy,
  onKeep,
  onSwitchOff,
}: PrivacyModeDialogProps) {
  const { t } = useTranslation();
  const id = useId();

  return (
    <Dialog
      open={open}
      onClose={busy ? undefined : onKeep}
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-text`}
    >
      <DialogTitle id={`${id}-title`}>{t(`${texts}.offTitle`)}</DialogTitle>

      <DialogContent>
        <DialogContentText
          id={`${id}-text`}
          sx={{ color: 'text.primary' }}
        >
          {t(`${texts}.offText`)}
        </DialogContentText>

        {note && (
          <DialogContentText sx={{ mt: 2 }}>{t(note)}</DialogContentText>
        )}
      </DialogContent>

      <DialogActions>
        <Button
          color="error"
          loading={busy}
          onClick={onSwitchOff}
        >
          {t(`${texts}.off`)}
        </Button>

        <Button
          variant="contained"
          autoFocus
          disabled={busy}
          onClick={onKeep}
        >
          {t(`${texts}.keep`)}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
