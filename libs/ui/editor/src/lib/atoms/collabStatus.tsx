import { useMutation } from '@apollo/client/react';
import styled from '@emotion/styled';
import { Avatar, Tooltip, useTheme } from '@mui/material';
import { visuallyHidden } from '@mui/utils';
import {
  type CollabConnectionCause,
  type CollabConnectionState,
  CreateCollabTicketDocument,
  getSettings,
  liveCollabConnection,
  subscribeCollabConnection,
} from '@wepublish/editor/api';
import { COLLAB_ONLINE_ROOM } from '@wepublish/permissions';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';

import { paletteColor } from '../paletteColor';
import { type OnlineSnapshot, connectOnline } from './collabOnline';
import { ConnectorLabel, StatusDot, StyledVersion } from './version';

const MAX_LISTED = 20;
const NAMED_CAUSES: CollabConnectionCause[] = [
  'ticket',
  1006,
  1011,
  1013,
  4404,
];

const DOT_COLORS: Record<CollabConnectionState, string> = {
  connected: 'success.main',
  connecting: 'warning.main',
  failing: 'error.main',
  notConfigured: 'text.disabled',
};

export const OnlineList = styled.ul`
  list-style: none;
  margin: 8px 0 0;
  padding: 0;
  display: grid;
  gap: 4px;
`;

export const OnlineEntry = styled.li<{ away: boolean }>`
  display: flex;
  align-items: center;
  gap: 6px;
  opacity: ${({ away }) => (away ? 0.6 : 1)};
`;

export function CollabStatus({ area = '' }: { area?: string }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const url = getSettings().collabURL;
  const [createTicket] = useMutation(CreateCollabTicketDocument);
  const live = useSyncExternalStore(
    subscribeCollabConnection,
    liveCollabConnection
  );
  const [online, setOnline] = useState<OnlineSnapshot>({
    connection: { state: url ? 'connecting' : 'notConfigured' },
    people: [],
  });
  const [detailsOpen, setDetailsOpen] = useState(false);
  const room = useRef<ReturnType<typeof connectOnline>>(undefined);

  useEffect(() => {
    if (!url) {
      return;
    }

    const connection = connectOnline(
      url,
      () =>
        createTicket({ variables: { room: COLLAB_ONLINE_ROOM } }).then(
          ({ data }) => data?.createCollabTicket
        ),
      setOnline
    );

    room.current = connection;

    return () => {
      room.current = undefined;
      connection.destroy();
    };
  }, [url, createTicket]);

  useEffect(() => room.current?.setArea(area), [area, url]);

  const { state, cause, lastSuccessAt } = live ?? online.connection;
  const others =
    online.connection.state === 'connected' ?
      online.people
        .filter(({ id }) => id !== online.self)
        .sort(
          (a, b) =>
            Number(b.active) - Number(a.active) || a.name.localeCompare(b.name)
        )
    : [];
  const lines = [t(`collabChannel.${state}`)];

  if (state === 'notConfigured') {
    lines.push(t('collabChannel.notConfiguredHint'));
  } else {
    if (state === 'failing' && cause !== undefined) {
      lines.push(
        t(
          NAMED_CAUSES.includes(cause) ?
            `collabChannel.cause.${cause}`
          : 'collabChannel.cause.other',
          { code: cause }
        )
      );
    }

    lines.push(
      lastSuccessAt ?
        t('collabChannel.lastSuccess', {
          value: lastSuccessAt.toLocaleString('de-CH'),
        })
      : t('collabChannel.lastSuccessNever')
    );
    lines.push(url ?? '');
  }

  const details = (
    <>
      <span style={{ whiteSpace: 'pre-line' }}>{lines.join('\n')}</span>
      {online.connection.state === 'connected' && (
        <OnlineList>
          {others.slice(0, MAX_LISTED).map(person => (
            <OnlineEntry
              key={person.id}
              away={!person.active}
            >
              <Avatar
                src={person.image}
                alt=""
                aria-hidden
                sx={{ width: 20, height: 20, fontSize: 10 }}
              >
                {person.name.charAt(0)}
              </Avatar>
              <span>
                {[
                  person.name,
                  person.area && t(person.area),
                  !person.active && t('collabChannel.away'),
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            </OnlineEntry>
          ))}
          {others.length > MAX_LISTED && (
            <li>
              {t('collabChannel.more', { count: others.length - MAX_LISTED })}
            </li>
          )}
          {!others.length && <li>{t('collabChannel.nobody')}</li>}
        </OnlineList>
      )}
    </>
  );

  return (
    <Tooltip
      describeChild
      open={detailsOpen}
      onOpen={() => setDetailsOpen(true)}
      onClose={() => setDetailsOpen(false)}
      title={details}
    >
      <StyledVersion
        type="button"
        onClick={() => setDetailsOpen(open => !open)}
      >
        <StatusDot
          dotColor={paletteColor(theme, DOT_COLORS[state])}
          aria-hidden
        />
        <ConnectorLabel>
          {others.length ?
            t('collabChannel.online', { count: others.length })
          : t('collabChannel.short')}
        </ConnectorLabel>
        <span style={visuallyHidden}>{t(`collabChannel.${state}`)}</span>
      </StyledVersion>
    </Tooltip>
  );
}
