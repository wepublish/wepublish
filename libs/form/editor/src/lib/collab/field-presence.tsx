import { Avatar, Box, Tooltip } from '@mui/material';
import { visuallyHidden } from '@mui/utils';
import { initialsOf } from '@wepublish/ui/editor';
import { useTranslation } from 'react-i18next';

import { useChanges, usePeers } from './collab-context';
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
  const covers = (key: string) =>
    key === path || (nested && key.startsWith(`${path}.`));
  const editing = uniquePeers(
    usePeers().filter(({ focus }) => focus !== null && covers(focus))
  );
  const { changedBy, names, self } = useChanges();
  const changers = [
    ...new Set(
      [...changedBy]
        .filter(([key, id]) => covers(key) && id !== self && names.has(id))
        .map(([, id]) => id)
    ),
  ].map(id => ({ id, name: names.get(id) ?? '' }));

  if (editing.length === 0 && changers.length === 0) {
    return null;
  }

  const changedByText = t('form.collab.changedBy', {
    names: changers.map(user => user.name).join(', '),
  });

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
      {changers.map(user => (
        <Tooltip
          key={user.id}
          title={changedByText}
        >
          <Avatar
            aria-hidden
            sx={{
              width: 16,
              height: 16,
              fontSize: 9,
              bgcolor: 'transparent',
              color: peerColor(user.id),
              border: `1.5px solid ${peerColor(user.id)}`,
            }}
          >
            {initialsOf(user.name)}
          </Avatar>
        </Tooltip>
      ))}
      {editing.length === 0 ? null : (
        <Box
          component="span"
          sx={visuallyHidden}
        >
          {t('form.collab.editing', {
            names: editing.map(peer => peer.name).join(', '),
          })}
        </Box>
      )}
      {changers.length === 0 ? null : (
        <Box
          component="span"
          sx={visuallyHidden}
        >
          {changedByText}
        </Box>
      )}
    </Box>
  );
}
