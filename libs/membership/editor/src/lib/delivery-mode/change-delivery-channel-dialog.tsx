import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  FormControlLabel,
  FormHelperText,
  Radio,
  RadioGroup,
  Stack,
  TextField,
} from '@mui/material';
import {
  DeliveryPreferenceOrigin,
  MailChannel,
  MailEmailSegment,
} from '@wepublish/editor/api';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { deliveryChannel } from './channels';

/** Whose decision a channel is: the person's own, or the editors'. */
type Basis =
  DeliveryPreferenceOrigin.UserChoice | DeliveryPreferenceOrigin.Manual;

const BASES: Basis[] = [
  DeliveryPreferenceOrigin.UserChoice,
  DeliveryPreferenceOrigin.Manual,
];

const NOTE_LENGTH = 200;

export type DeliveryChannelDecision = {
  userChoice: boolean;
  reason: string | null;
};

export type ChangeDeliveryChannelDialogProps = {
  /** Where the person is now, and how they got there. */
  current: {
    channel: MailChannel;
    origin?: DeliveryPreferenceOrigin | null;
    emailSegment: MailEmailSegment;
  };
  /** The channel asked for; the current one to change only whose decision it is. */
  target: MailChannel;
  loading?: boolean;
  onConfirm(decision: DeliveryChannelDecision): void;
  onClose(): void;
};

/**
 * The step between a click and a changed channel: it says what changes, asks
 * whose decision it is, and warns before a person's own wish is undone.
 * Mounted only while open, so every opening starts afresh.
 */
export function ChangeDeliveryChannelDialog({
  current,
  target,
  loading,
  onConfirm,
  onClose,
}: ChangeDeliveryChannelDialogProps) {
  const { t } = useTranslation();
  const switching = target !== current.channel;
  // Whatever else put the person on their channel, no wish is known.
  const recorded: Basis =
    current.origin === DeliveryPreferenceOrigin.UserChoice ?
      DeliveryPreferenceOrigin.UserChoice
    : DeliveryPreferenceOrigin.Manual;
  // The dialog opens on what holds now. Only a switch against a recorded wish
  // has to be answered: the wish cannot be carried over to the other channel.
  const [basis, setBasis] = useState<Basis | null>(
    switching && recorded === DeliveryPreferenceOrigin.UserChoice ?
      null
    : recorded
  );
  const [note, setNote] = useState('');

  const to = deliveryChannel(target);
  const from = deliveryChannel(current.channel);
  const overridesUserChoice =
    switching && current.origin === DeliveryPreferenceOrigin.UserChoice;
  const emailUnreachable =
    switching && to.unreachableEmailSegments.includes(current.emailSegment);
  // Saving what is recorded already would only pretend something happened.
  const unanswered = !basis || (!switching && basis === recorded);

  return (
    <Dialog
      open
      fullWidth
      maxWidth="xs"
      onClose={onClose}
    >
      <DialogTitle id="delivery-channel-change-title">
        {t(`deliveryChannel.change.${switching ? 'title' : 'basisTitle'}`, {
          channel: t(to.labelKey),
        })}
      </DialogTitle>

      <DialogContent>
        <Stack spacing={2}>
          {overridesUserChoice && (
            <Alert severity="warning">
              {t('deliveryChannel.change.overridesUserChoice', {
                channel: t(from.labelKey),
              })}
            </Alert>
          )}

          {emailUnreachable && (
            <Alert severity="warning">
              {t('deliveryChannel.user.emailUnreachable', {
                segment: t(`mailSend.emailSegments.${current.emailSegment}`),
              })}
            </Alert>
          )}

          <FormControl>
            <RadioGroup
              aria-labelledby="delivery-channel-change-title"
              value={basis ?? ''}
              onChange={(_event, value) => setBasis(value as Basis)}
            >
              {BASES.map(option => (
                <FormControlLabel
                  key={option}
                  value={option}
                  control={<Radio size="small" />}
                  label={
                    option === DeliveryPreferenceOrigin.UserChoice ?
                      // The wish names the channel: «User wünscht: Brief».
                      t('deliveryChannel.change.basis.userChoice', {
                        channel: t(to.labelKey),
                      })
                    : t(`deliveryChannel.change.basis.${option}`)
                  }
                />
              ))}
            </RadioGroup>
            <FormHelperText sx={{ marginLeft: 0 }}>
              {t('deliveryChannel.change.userChoiceHint')}
            </FormHelperText>
          </FormControl>

          <TextField
            label={t('deliveryChannel.change.note')}
            value={note}
            onChange={event => setNote(event.target.value)}
            size="small"
            fullWidth
            slotProps={{ htmlInput: { maxLength: NOTE_LENGTH } }}
          />
        </Stack>
      </DialogContent>

      <DialogActions>
        <Button
          variant="text"
          onClick={onClose}
        >
          {t('cancel')}
        </Button>
        <Button
          variant="contained"
          disabled={unanswered}
          loading={loading}
          onClick={() =>
            onConfirm({
              userChoice: basis === DeliveryPreferenceOrigin.UserChoice,
              reason: note.trim() || null,
            })
          }
        >
          {t(`deliveryChannel.change.${switching ? 'confirm' : 'save'}`)}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
