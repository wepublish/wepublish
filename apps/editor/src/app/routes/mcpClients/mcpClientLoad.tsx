import { useQuery } from '@apollo/client/react';
import { Box, Chip, Typography } from '@mui/material';
import {
  type McpClientLoadQuery,
  McpClientLoadDocument,
} from '@wepublish/editor/api';
import { InfoTooltip } from '@wepublish/ui/editor';
import { useTranslation } from 'react-i18next';

type Load = McpClientLoadQuery['mcpClientLoad'];
type ClientLoad = Load['clients'][number];
type Minute = ClientLoad['minutes'][number];

const MINUTES = 60;
const POLL_MS = 30_000;
const CHART_WIDTH = 120;
const CHART_HEIGHT = 24;
const NOTHING = '–';

const requestsIn = ({ calls, refused }: Minute) => calls + refused;

export const peakOf = (minutes: readonly Minute[]) =>
  Math.max(0, ...minutes.map(requestsIn));

export function useMcpClientLoad() {
  const { data, error } = useQuery(McpClientLoadDocument, {
    variables: { minutes: MINUTES },
    context: { quiet: true },
    pollInterval: POLL_MS,
    skipPollAttempt: () => document.visibilityState === 'hidden',
  });

  return {
    load: error ? undefined : data?.mcpClientLoad,
    failed: !!error,
  };
}

export function McpLoadSummary({
  load,
  failed,
}: {
  load: Load | undefined;
  failed: boolean;
}) {
  const { t } = useTranslation();

  if (failed) {
    return (
      <Typography
        variant="body2"
        color="textSecondary"
        sx={{ mt: 2 }}
      >
        {t('mcpClients.load.unavailable')}
      </Typography>
    );
  }

  if (!load) {
    return null;
  }

  const hour = load.clients.reduce(
    (sum, { lastHour }) => ({
      calls: sum.calls + lastHour.calls,
      errors: sum.errors + lastHour.errors,
      refused: sum.refused + lastHour.refused,
    }),
    { calls: 0, errors: 0, refused: 0 }
  );

  return (
    <Typography
      variant="body2"
      sx={{ mt: 2 }}
    >
      {load.capacity > 0 && (
        <>
          {t('mcpClients.load.slots', {
            count: load.capacity,
            running: load.running,
          })}
          , {t('mcpClients.load.waiting', { count: load.waiting })}
          {' · '}
        </>
      )}
      {t('mcpClients.load.lastHour')}{' '}
      {t('mcpClients.load.calls', { count: hour.calls })},{' '}
      {t('mcpClients.load.errors', { count: hour.errors })},{' '}
      {t('mcpClients.load.refused', { count: hour.refused })}{' '}
      <InfoTooltip
        text={`${t('mcpClients.load.help')} ${t(
          load.sharedAcrossReplicas ?
            'mcpClients.load.helpShared'
          : 'mcpClients.load.helpLocal'
        )}`}
      />
    </Typography>
  );
}

export function LoadChart({
  minutes,
  scale,
}: {
  minutes: readonly Minute[];
  scale: number;
}) {
  const { t } = useTranslation();
  const step = CHART_WIDTH / Math.max(minutes.length, 1);
  const heightOf = (value: number) =>
    (value / Math.max(scale, 1)) * CHART_HEIGHT;

  return (
    <Box
      component="svg"
      role="img"
      aria-label={t('mcpClients.load.chart', { count: peakOf(minutes) })}
      viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
      width={CHART_WIDTH}
      height={CHART_HEIGHT}
      sx={{
        display: 'block',
        color: 'primary.main',
        borderBottom: 1,
        borderColor: 'divider',
      }}
    >
      {minutes.map((minute, index) => {
        if (!requestsIn(minute)) {
          return null;
        }

        const calls = heightOf(minute.calls);
        const refused = heightOf(minute.refused);
        const top = CHART_HEIGHT - Math.max(calls + refused, 1);

        return (
          <g key={minute.start}>
            {minute.calls > 0 && (
              <rect
                x={index * step}
                y={CHART_HEIGHT - Math.max(calls, 1)}
                width={step * 0.75}
                height={Math.max(calls, 1)}
                fill="currentColor"
              />
            )}
            {minute.refused > 0 && (
              <Box
                component="rect"
                x={index * step}
                y={top}
                width={step * 0.75}
                height={Math.max(refused, 1)}
                fill="currentColor"
                sx={{ color: 'warning.main' }}
              />
            )}
          </g>
        );
      })}
    </Box>
  );
}

export function LoadCount({
  value,
  tone,
}: {
  value: number | undefined;
  tone?: 'error' | 'warning';
}) {
  const { i18n } = useTranslation();

  if (value === undefined) {
    return NOTHING;
  }

  const text = new Intl.NumberFormat(i18n.language).format(value);

  return tone && value > 0 ?
      <Chip
        size="small"
        color={tone}
        label={text}
      />
    : text;
}

export function useLoadFormat() {
  const { t, i18n } = useTranslation();

  const duration = (count: ClientLoad['lastDay'] | undefined) => {
    if (!count?.calls) {
      return NOTHING;
    }

    const ms = count.durationMs / count.calls;

    return ms < 1000 ?
        new Intl.NumberFormat(i18n.language, {
          style: 'unit',
          unit: 'millisecond',
          unitDisplay: 'short',
          maximumFractionDigits: 0,
        }).format(ms)
      : new Intl.NumberFormat(i18n.language, {
          style: 'unit',
          unit: 'second',
          unitDisplay: 'short',
          maximumFractionDigits: 1,
        }).format(ms / 1000);
  };

  const lastUsed = (at: string | null | undefined) => {
    if (!at) {
      return NOTHING;
    }

    const minutes = Math.floor((Date.now() - new Date(at).getTime()) / 60_000);
    const relative = new Intl.RelativeTimeFormat(i18n.language, {
      style: 'short',
      numeric: 'auto',
    });

    if (minutes < 1) {
      return t('mcpClients.load.justNow');
    }

    return minutes < 60 ?
        relative.format(-minutes, 'minute')
      : relative.format(-Math.floor(minutes / 60), 'hour');
  };

  return { duration, lastUsed };
}
