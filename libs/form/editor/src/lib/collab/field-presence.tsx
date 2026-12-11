import { Avatar, Box } from '@mui/material';
import { visuallyHidden } from '@mui/utils';
import { initialsOf } from '@wepublish/ui/editor';
import { useTranslation } from 'react-i18next';

import { usePeers } from './collab-context';
import { peerColor } from './peer-color';
import { uniquePeers } from './presence-store';

export function FieldPresence({
  path,
  nested = false,
}: {
  readonly path: string;
  readonly nested?: boolean;
}) {
  const { t } = useTranslation();
  const editing = uniquePeers(
    usePeers().filter(
      ({ focus }) =>
        focus !== null &&
        (focus === path || (nested && focus.startsWith(`${path}.`)))
    )
  );

  if (editing.length === 0) {
    return null;
  }

  return (
    <Box
      component="span"
      sx={{
        display: 'inline-flex',
        gap: 0.25,
        ml: 0.5,
        verticalAlign: 'middle',
      }}
    >
      {editing.map(peer => (
        <Avatar
          key={peer.id}
          aria-hidden
          sx={{
            width: 16,
            height: 16,
            fontSize: 9,
            bgcolor: peerColor(peer.id),
            color: 'common.white',
          }}
        >
          {initialsOf(peer.name)}
        </Avatar>
      ))}
      <Box
        component="span"
        sx={visuallyHidden}
      >
        {t('form.collab.editing', {
          names: editing.map(peer => peer.name).join(', '),
        })}
      </Box>
    </Box>
  );
}
