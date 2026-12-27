import {
  Avatar,
  AvatarGroup,
  type AvatarProps,
  Chip,
  List,
  ListItem,
  ListItemAvatar,
  ListItemText,
  Popover,
  Tooltip,
  Typography,
} from '@mui/material';
import { initialsOf } from '@wepublish/ui/editor';
import { type MouseEvent, useContext, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { CollabContext, useChanges, usePeers } from './collab-context';
import { peerColor } from './peer-color';
import { type Peer, uniquePeers } from './presence-store';

const MAX_AVATARS = 4;

function SurplusButton(props: AvatarProps<'button'>) {
  return (
    <Avatar
      {...props}
      component="button"
    />
  );
}

function PeerAvatar({ peer, layer }: { peer: Peer; layer?: number }) {
  return (
    <Avatar
      src={peer.image ?? undefined}
      alt={peer.name}
      sx={{
        bgcolor: peerColor(peer.id),
        color: 'common.white',
        zIndex: layer,
      }}
    >
      {initialsOf(peer.name)}
    </Avatar>
  );
}

export function PresenceAvatars() {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const collab = useContext(CollabContext);
  const peers = uniquePeers(usePeers());
  const { names, self } = useChanges();
  const unsaved = [...names]
    .filter(([id]) => id !== self)
    .map(([, name]) => name);
  const { t } = useTranslation();

  if (collab === null) {
    return null;
  }

  if (collab.unavailable) {
    return (
      <Chip
        size="small"
        variant="outlined"
        color="default"
        label={t('form.collab.unavailable')}
        sx={{ color: 'text.secondary' }}
      />
    );
  }

  if (peers.length === 0 && unsaved.length === 0) {
    return null;
  }

  const hidden = peers.length > MAX_AVATARS ? peers.slice(MAX_AVATARS - 1) : [];

  return (
    <>
      {unsaved.length === 0 ? null : (
        <Typography
          component="span"
          variant="caption"
          color="text.secondary"
        >
          {t('form.collab.unsaved', { names: unsaved.join(', ') })}
        </Typography>
      )}
      {peers.length === 0 ? null : (
        <AvatarGroup
          max={MAX_AVATARS}
          role="group"
          aria-label={t('form.collab.present', {
            names: peers.map(peer => peer.name).join(', '),
          })}
          slots={{ surplus: SurplusButton }}
          slotProps={{
            surplus: {
              'aria-label': t('form.collab.more', { count: hidden.length }),
              'aria-haspopup': 'true',
              'aria-expanded': anchor !== null,
              onClick: (event: MouseEvent<HTMLElement>) =>
                setAnchor(event.currentTarget),
              sx: { zIndex: MAX_AVATARS, cursor: 'pointer', p: 0 },
            },
          }}
          sx={{ '& .MuiAvatar-root': { width: 28, height: 28, fontSize: 12 } }}
        >
          {peers.map((peer, index) => (
            <Tooltip
              key={peer.id}
              title={peer.name}
            >
              <PeerAvatar
                peer={peer}
                layer={index}
              />
            </Tooltip>
          ))}
        </AvatarGroup>
      )}
      <Popover
        open={anchor !== null}
        anchorEl={anchor}
        onClose={() => setAnchor(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}
      >
        <List dense>
          {hidden.map(peer => (
            <ListItem key={peer.id}>
              <ListItemAvatar>
                <PeerAvatar peer={peer} />
              </ListItemAvatar>
              <ListItemText primary={peer.name} />
            </ListItem>
          ))}
        </List>
      </Popover>
    </>
  );
}
