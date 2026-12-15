import { useQuery } from '@apollo/client/react';
import styled from '@emotion/styled';
import { Tooltip, useTheme } from '@mui/material';
import { visuallyHidden } from '@mui/utils';
import {
  OneChannelConnectionState,
  OneChannelStatusDocument,
  VersionInformationDocument,
} from '@wepublish/editor/api';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { paletteColor } from '../paletteColor';

export const StyledVersion = styled.button`
  padding: 4px 8px 10px 16px;
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  box-sizing: border-box;
  border: 0;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: default;
  background-color: ${({ theme }) => theme.vars.palette.background.default};

  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.vars.palette.primary.main};
    outline-offset: -2px;
  }
`;

export const StatusRow = styled.div`
  display: flex;
  background-color: ${({ theme }) => theme.vars.palette.background.default};

  > * {
    flex: 1 1 0;
    min-width: 0;
  }

  > * + * {
    padding-left: 8px;
  }
`;

export const StatusDot = styled.span<{ dotColor: string }>`
  width: 8px;
  height: 8px;
  border-radius: 50%;
  flex-shrink: 0;
  background-color: ${({ dotColor }) => dotColor};
`;

export const ConnectorLabel = styled.div`
  min-width: 0;
  font-size: 11px;
  line-height: 1.3;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
`;

/**
 * What the API answers when no `.version` file was deployed — a dev build, or a
 * container built without the stamp. It is not a version, so it is not shown.
 */
const UNKNOWN_VERSION = '<!- VERSION UNKNOWN -!>';

const DOT_COLORS: Record<OneChannelConnectionState, string> = {
  [OneChannelConnectionState.Connected]: 'success.main',
  [OneChannelConnectionState.Failing]: 'warning.main',
  [OneChannelConnectionState.NotConfigured]: 'error.main',
};

const STATE_LABELS = {
  [OneChannelConnectionState.Connected]: 'oneChannel.connected',
  [OneChannelConnectionState.Failing]: 'oneChannel.failing',
  [OneChannelConnectionState.NotConfigured]: 'oneChannel.notConfigured',
} as const satisfies Record<OneChannelConnectionState, string>;

export function Version() {
  const { t } = useTranslation();
  const theme = useTheme();
  const [detailsOpen, setDetailsOpen] = useState(false);
  const { data: versionData } = useQuery(VersionInformationDocument);
  const { data: channelData } = useQuery(OneChannelStatusDocument);

  // The API returns the whole label ("Deployed Version: 890550c"), so it is
  // shown as-is rather than wrapped in another one.
  const rawVersion = versionData?.versionInformation?.version ?? '';
  const version = rawVersion === UNKNOWN_VERSION ? '' : rawVersion;
  const status = channelData?.oneChannelStatus;

  const formatDate = (value?: string | null) => {
    if (!value) {
      return null;
    }

    return new Date(value).toLocaleString('de-CH');
  };

  // The deployed version lives in here rather than on the sidebar: it is
  // looked up rarely, while the connector state is meant to be glanceable.
  const buildTooltip = () => {
    const lines: string[] = [];
    const withVersion = () => {
      if (version) {
        lines.push(version);
      }

      return lines.join('\n');
    };

    if (!status) {
      return withVersion();
    }

    const lastSuccess = formatDate(status.lastSuccessAt);

    if (status.state === OneChannelConnectionState.NotConfigured) {
      lines.push(t('oneChannel.notConfigured'));
      lines.push(t('oneChannel.notConfiguredHint'));
      lines.push(t('oneChannel.lastSuccessNever'));

      return withVersion();
    }

    lines.push(
      status.state === OneChannelConnectionState.Connected ?
        t('oneChannel.connected')
      : t('oneChannel.failing')
    );

    lines.push(
      lastSuccess ?
        t('oneChannel.lastSuccess', { value: lastSuccess })
      : t('oneChannel.lastSuccessNever')
    );

    if (status.state === OneChannelConnectionState.Failing) {
      lines.push(
        t('oneChannel.lastAttemptFailed', {
          value: formatDate(status.lastAttemptAt) ?? '-',
          error: status.lastError ?? '-',
        })
      );
    }

    if (status.oneUrl) {
      lines.push(status.oneUrl);
    }

    return withVersion();
  };

  const tooltip = buildTooltip();
  const state = status?.state ?? OneChannelConnectionState.NotConfigured;

  return (
    <Tooltip
      describeChild
      open={detailsOpen}
      onOpen={() => setDetailsOpen(true)}
      onClose={() => setDetailsOpen(false)}
      title={<span style={{ whiteSpace: 'pre-line' }}>{tooltip}</span>}
    >
      <StyledVersion
        type="button"
        onClick={() => setDetailsOpen(open => !open)}
      >
        <StatusDot
          dotColor={paletteColor(theme, DOT_COLORS[state])}
          aria-hidden
        />
        <ConnectorLabel>{t('oneChannel.short')}</ConnectorLabel>
        {status && <span style={visuallyHidden}>{t(STATE_LABELS[state])}</span>}
      </StyledVersion>
    </Tooltip>
  );
}

export default Version;
