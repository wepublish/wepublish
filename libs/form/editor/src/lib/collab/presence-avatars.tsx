import { Avatar, AvatarGroup, Chip, Tooltip } from '@mui/material';
import { initialsOf } from '@wepublish/ui/editor';
import { useContext } from 'react';
import { useTranslation } from 'react-i18next';

import { CollabContext, usePeers } from './collab-context';
import { peerColor } from './peer-color';
import { uniquePeers } from './presence-store';

export function PresenceAvatars() {
  const collab = useContext(CollabContext);
  const peers = uniquePeers(usePeers());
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

  if (peers.length === 0) {
    return null;
  }

  return (
    <AvatarGroup
      max={4}
      role="group"
      aria-label={t('form.collab.present', {
        names: peers.map(peer => peer.name).join(', '),
      })}
      sx={{ '& .MuiAvatar-root': { width: 28, height: 28, fontSize: 12 } }}
    >
      {peers.map(peer => (
        <Tooltip
          key={peer.id}
          title={peer.name}
        >
          <Avatar
            src={peer.image ?? undefined}
            alt={peer.name}
            sx={{
              bgcolor: peerColor(peer.id),
              '&&': { borderColor: peerColor(peer.id) },
              color: 'common.white',
            }}
          >
            {initialsOf(peer.name)}
          </Avatar>
        </Tooltip>
      ))}
    </AvatarGroup>
  );
}
