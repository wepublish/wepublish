import { Stack, TextField, Typography } from '@mui/material';
import { MailChannel } from '@wepublish/editor/api';
import { InfoTooltip } from '@wepublish/ui/editor';
import { useContext, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { deliveryChannel } from '../delivery-mode/channels';
import { SubscriptionClientContext } from './graphql-client-context';

/** What a channel that is switched from once only to repeating starts at. */
const DEFAULT_REPEAT_DAYS = 7;
const MAX_REPEAT_DAYS = 365;

const FIELD_OF_CHANNEL = {
  [MailChannel.Mail]: 'mailRepeatDays',
  [MailChannel.Letter]: 'letterRepeatDays',
} as const satisfies Record<MailChannel, string>;

type RepeatDays = {
  mailRepeatDays?: number | null;
  letterRepeatDays?: number | null;
};

interface RenewalFailedRepeatProps {
  interval: { id: string } & RepeatDays;
  /** The channels the event goes out on. */
  channels: MailChannel[];
  disabled: boolean;
}

/**
 * A renewal that fails is charged again every night. How often the message
 * about it goes out again is set here, for each channel: every so many days,
 * or once only.
 */
export function RenewalFailedRepeat({
  interval,
  channels,
  disabled,
}: RenewalFailedRepeatProps) {
  const { t } = useTranslation();
  const client = useContext(SubscriptionClientContext);

  // Only the days of the one channel are sent: the rest stays as it is.
  const save = (channel: MailChannel, days: number | null) =>
    client.updateSubscriptionInterval({
      variables: { id: interval.id, [FIELD_OF_CHANNEL[channel]]: days },
    });

  return (
    <Stack
      role="group"
      aria-label={t('mailTemplateSelect.repeat.group')}
      direction="row"
      spacing={2}
      useFlexGap
      sx={{ alignItems: 'center', flexWrap: 'wrap' }}
    >
      {channels.map(channel => (
        <ChannelRepeat
          key={channel}
          label={t(deliveryChannel(channel).labelKey)}
          days={interval[FIELD_OF_CHANNEL[channel]] ?? null}
          disabled={disabled}
          onChange={days => save(channel, days)}
        />
      ))}
      <InfoTooltip text={t('mailTemplateSelect.repeat.hint')} />
    </Stack>
  );
}

interface ChannelRepeatProps {
  label: string;
  days: number | null;
  disabled: boolean;
  onChange(days: number | null): void;
}

function ChannelRepeat({
  label,
  days,
  disabled,
  onChange,
}: ChannelRepeatProps) {
  const { t } = useTranslation();
  // What is being typed; null while the field shows the stored days.
  const [typed, setTyped] = useState<string | null>(null);

  // Saved once the field is left, so that «14» is not first saved as «1».
  // Anything that is no number of days falls back to the stored ones.
  const commit = () => {
    const value = Number(typed);

    setTyped(null);

    if (
      typed !== null &&
      typed.trim() !== '' &&
      Number.isInteger(value) &&
      value >= 1 &&
      value <= MAX_REPEAT_DAYS &&
      value !== days
    ) {
      onChange(value);
    }
  };

  return (
    <Stack
      role="group"
      aria-label={label}
      direction="row"
      spacing={1}
      sx={{ alignItems: 'center', whiteSpace: 'nowrap' }}
    >
      <Typography variant="body2">{label}</Typography>
      <TextField
        select
        size="small"
        value={days === null ? 'once' : 'repeat'}
        disabled={disabled}
        onChange={event =>
          onChange(event.target.value === 'once' ? null : DEFAULT_REPEAT_DAYS)
        }
        slotProps={{
          select: { native: true },
          htmlInput: { 'aria-label': t('mailTemplateSelect.repeat.mode') },
        }}
      >
        <option value="once">{t('mailTemplateSelect.repeat.once')}</option>
        <option value="repeat">
          {t('mailTemplateSelect.repeat.repeated')}
        </option>
      </TextField>
      {days !== null && (
        <>
          <Typography variant="body2">
            {t('mailTemplateSelect.repeat.every')}
          </Typography>
          <TextField
            type="number"
            size="small"
            value={typed ?? String(days ?? '')}
            disabled={disabled}
            onChange={event => setTyped(event.target.value)}
            onBlur={commit}
            onKeyDown={event => {
              if (event.key === 'Enter') {
                commit();
              }
            }}
            slotProps={{
              htmlInput: {
                'aria-label': t('mailTemplateSelect.repeat.daysLabel'),
                min: 1,
                max: MAX_REPEAT_DAYS,
                step: 1,
              },
            }}
            sx={{ width: '5.5rem' }}
          />
          <Typography variant="body2">
            {t('mailTemplateSelect.repeat.days')}
          </Typography>
        </>
      )}
    </Stack>
  );
}
