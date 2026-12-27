import { useMutation, useQuery } from '@apollo/client/react';
import {
  Alert,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Stack,
  Tooltip,
  Typography,
} from '@mui/material';
import {
  ConfirmDeliverySuggestionDocument,
  DeliveryPreferenceOrigin,
  KeepDeliverySuggestionDocument,
  MailChannel,
  SetUserDeliveryModeDocument,
  UserDeliveryPreferenceDocument,
  UserDeliverySuggestionDocument,
} from '@wepublish/editor/api';
import {
  enqueueSnackbar,
  humanizeError,
  useAuthorisation,
} from '@wepublish/ui/editor';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import {
  ChangeDeliveryChannelDialog,
  DeliveryChannelDecision,
} from './change-delivery-channel-dialog';
import {
  DEFAULT_DELIVERY_CHANNEL,
  deliveryChannel,
  suggestionMove,
  useDeliveryChannels,
} from './channels';
import { describeDeliveryChangeDetails, reasonKey } from './delivery-change';
import { usePaperLetterFlow } from './use-paper-letter-flow';

export type UserDeliveryChannelProps = {
  userId: string;
};

/** Everything a decision here changes elsewhere. */
const REFRESH = [
  'UserDeliveryPreference',
  'UserDeliverySuggestion',
  'DeliverySuggestionCounts',
  'DeliveryChannelCounts',
];

const showError = (error: unknown) =>
  enqueueSnackbar(humanizeError(error as never), { variant: 'error' });

const formatDate = (iso: string) => new Date(iso).toLocaleDateString();

/**
 * The person's channel, their open suggestion and the ways to change both.
 * Two components read it so the controls can sit in a card's header and the
 * notes in its body; Apollo answers the second reader from the cache.
 */
function useUserDeliveryChannel(userId: string) {
  const { t } = useTranslation();
  const enabled = usePaperLetterFlow();
  const canManage = !!useAuthorisation('CAN_MANAGE_USER-DELIVERY-MODE');
  const channels = useDeliveryChannels();

  const { data } = useQuery(UserDeliveryPreferenceDocument, {
    variables: { userId },
    skip: !enabled,
  });
  const { data: suggested } = useQuery(UserDeliverySuggestionDocument, {
    variables: { userId },
    skip: !enabled,
  });

  // What the person was on when the change was asked for: saving only whose
  // decision the channel is moves nobody.
  const before = useRef<MailChannel | null>(null);
  const [setMode, { loading: switching }] = useMutation(
    SetUserDeliveryModeDocument,
    {
      refetchQueries: REFRESH,
      onError: showError,
      onCompleted: ({ setUserDeliveryMode: next }) =>
        enqueueSnackbar(
          next.channel === before.current ?
            t('deliveryChannel.user.basisSaved')
          : t('deliveryChannel.user.switched', {
              channel: t(deliveryChannel(next.channel).labelKey),
            }),
          { variant: 'success' }
        ),
    }
  );
  const [confirm, { loading: confirming }] = useMutation(
    ConfirmDeliverySuggestionDocument,
    { refetchQueries: REFRESH, onError: showError }
  );
  const [keep, { loading: keeping }] = useMutation(
    KeepDeliverySuggestionDocument,
    { refetchQueries: REFRESH, onError: showError }
  );

  const preference = data?.userDeliveryPreference;

  return {
    t,
    canManage,
    channels,
    preference: enabled ? preference : undefined,
    suggestion: enabled ? suggested?.userDeliverySuggestion : undefined,
    change: (channel: MailChannel, decision: DeliveryChannelDecision) => {
      before.current = preference?.channel ?? null;

      return setMode({ variables: { userId, channel, ...decision } });
    },
    switching,
    confirm: (id: string) => confirm({ variables: { id } }),
    confirming,
    keep: (id: string) => keep({ variables: { id } }),
    keeping,
  };
}

/**
 * For a card header: which way this person's automated messages go, whether
 * that is their own wish, and the way to change either for those who may.
 * Nothing changes on a click: a dialog asks whose decision it is first.
 */
export function UserDeliveryChannelControls({
  userId,
}: UserDeliveryChannelProps) {
  const { t, canManage, channels, preference, change, switching } =
    useUserDeliveryChannel(userId);
  // The channel the open dialog is about; the current one to change only
  // whose decision it is.
  const [asked, setAsked] = useState<MailChannel | null>(null);

  if (!preference) {
    return null;
  }

  const ownWish = preference.origin === DeliveryPreferenceOrigin.UserChoice;
  // «User wünscht: Brief», or the offer to set a preference.
  const basisLabel =
    ownWish ?
      t('deliveryChannel.user.basis.userChoice', {
        channel: t(deliveryChannel(preference.channel).labelKey),
      })
    : t('deliveryChannel.user.basis.record');

  return (
    <Stack
      direction="row"
      spacing={1}
      useFlexGap
      sx={{ alignItems: 'center', flexWrap: 'wrap' }}
    >
      <Typography
        variant="caption"
        sx={{ color: 'text.secondary' }}
      >
        {t('deliveryChannel.user.channelLabel')}
      </Typography>
      {/* One pill per channel, the current one filled; clicking another asks
          for the switch, for those who may. */}
      {channels.map(option => {
        const active = option.channel === preference.channel;
        const outOfReach =
          option.needsPostalAddress && !preference.canReceiveLetters;
        const clickable = canManage && !active && !switching;

        return (
          <Chip
            key={option.channel}
            size="small"
            variant={active ? 'filled' : 'outlined'}
            color={option.colour}
            icon={<option.icon />}
            label={t(option.labelKey)}
            disabled={outOfReach}
            onClick={clickable ? () => setAsked(option.channel) : undefined}
          />
        );
      })}

      {/* A wish is worth seeing at a glance; any other way onto the channel
          stays with the overview. Those who may can record or withdraw it. */}
      {canManage ?
        <Tooltip
          // The button keeps its own name; the tooltip only adds to it.
          describeChild
          title={
            ownWish ?
              t('deliveryChannel.user.basis.active', {
                details: describeDeliveryChangeDetails(
                  t,
                  preference,
                  formatDate
                ),
              })
            : ''
          }
        >
          <Button
            size="small"
            variant="text"
            disabled={switching}
            onClick={() => setAsked(preference.channel)}
          >
            {basisLabel}
          </Button>
        </Tooltip>
      : ownWish && (
          <Typography
            variant="caption"
            sx={{ color: 'text.secondary' }}
          >
            {basisLabel}
          </Typography>
        )
      }

      {asked && (
        <ChangeDeliveryChannelDialog
          current={preference}
          target={asked}
          loading={switching}
          onClose={() => setAsked(null)}
          onConfirm={async decision => {
            try {
              await change(asked, decision);
              setAsked(null);
            } catch {
              // onError has told the editor; the dialog stays open with the note.
            }
          }}
        />
      )}
    </Stack>
  );
}

/**
 * For the card's body: why letters may be out of reach, and the person's
 * open suggestion to apply or keep. Renders nothing when there is nothing
 * to say.
 */
export function UserDeliveryChannelNotes({ userId }: UserDeliveryChannelProps) {
  const {
    t,
    canManage,
    preference,
    suggestion,
    confirm,
    confirming,
    keep,
    keeping,
  } = useUserDeliveryChannel(userId);
  const [asking, setAsking] = useState(false);

  if (!preference) {
    return null;
  }

  const current = deliveryChannel(preference.channel);
  const move = suggestion && suggestionMove(suggestion.kind);
  // Email may always be chosen; say when it will not reach this person.
  const emailUnreachable = deliveryChannel(
    DEFAULT_DELIVERY_CHANNEL
  ).unreachableEmailSegments.includes(preference.emailSegment);

  // How the person got onto their channel stays with the overview; here only
  // what asks for a decision or explains a pill.
  if (preference.canReceiveLetters && !emailUnreachable && !suggestion) {
    return null;
  }

  return (
    <Box sx={{ px: 2, pb: 1.5 }}>
      <Stack
        spacing={1}
        sx={{ alignItems: 'flex-start' }}
      >
        {!preference.canReceiveLetters && (
          <Typography
            variant="caption"
            sx={{ color: 'text.secondary' }}
          >
            {t('deliveryMode.noAddress')}
          </Typography>
        )}

        {emailUnreachable && (
          <Typography
            variant="caption"
            sx={{ color: 'warning.main' }}
          >
            {t('deliveryChannel.user.emailUnreachable', {
              segment: t(`mailSend.emailSegments.${preference.emailSegment}`),
            })}
          </Typography>
        )}

        {suggestion && move && (
          <Alert
            severity="info"
            sx={{ width: '100%' }}
          >
            <Stack spacing={1}>
              <strong>
                {t('deliveryChannel.user.suggestion', {
                  move: t(deliveryChannel(move.to).switchToKey),
                })}
              </strong>
              <Stack
                direction="row"
                spacing={1}
                sx={{ alignItems: 'center' }}
              >
                <Chip
                  size="small"
                  label={t(
                    `deliveryMode.reason.${reasonKey(suggestion.reason)}`
                  )}
                />
                <Typography variant="caption">
                  {t('deliveryMode.table.since')}{' '}
                  {formatDate(suggestion.createdAt)}
                </Typography>
              </Stack>
              {canManage && (
                <Stack
                  direction="row"
                  spacing={1}
                >
                  <Button
                    variant="outlined"
                    size="small"
                    loading={confirming}
                    onClick={() => confirm(suggestion.id)}
                  >
                    {t('deliveryMode.confirm')}
                  </Button>
                  <Button
                    variant="text"
                    size="small"
                    onClick={() => setAsking(true)}
                  >
                    {t('deliveryChannel.suggestions.keep')}
                  </Button>
                </Stack>
              )}
            </Stack>
          </Alert>
        )}
      </Stack>

      {/* Keeping is a manual decision: the nightly run never proposes this
          person again, in either direction. Say so before it happens. */}
      <Dialog
        open={asking}
        onClose={() => setAsking(false)}
      >
        <DialogTitle>{t('deliveryChannel.suggestions.keepTitle')}</DialogTitle>
        <DialogContent>
          {suggestion &&
            t('deliveryChannel.suggestions.keepText', {
              name: [suggestion.user.firstName, suggestion.user.name]
                .filter(Boolean)
                .join(' '),
              channel: t(current.labelKey),
            })}
        </DialogContent>
        <DialogActions>
          <Button
            variant="text"
            onClick={() => setAsking(false)}
          >
            {t('cancel')}
          </Button>
          <Button
            variant="contained"
            loading={keeping}
            onClick={() => {
              setAsking(false);

              if (suggestion) {
                keep(suggestion.id);
              }
            }}
          >
            {t('deliveryChannel.suggestions.keepYes')}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
