import { useMutation } from '@apollo/client/react';
import {
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Tooltip,
} from '@mui/material';
import {
  type FullMcpConnectionFragment,
  EndMcpConnectionDocument,
} from '@wepublish/editor/api';
import {
  DataTable,
  type DataTableColumn,
  enqueueSnackbar,
  humanizeError,
  IconButton,
  IconButtonTooltip,
  TableWrapper,
} from '@wepublish/ui/editor';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MdLinkOff } from 'react-icons/md';

import { AccessLabel } from '../mcpClients/accessLevels';

export type McpConnectionTableProps = {
  readonly connections: readonly FullMcpConnectionFragment[];
  readonly loading: boolean;
  readonly failed?: boolean;
  readonly refetchQuery: 'McpConnections' | 'MyMcpConnections';
  readonly showPerson?: boolean;
};

export function McpConnectionTable({
  connections,
  loading,
  failed = false,
  refetchQuery,
  showPerson = false,
}: McpConnectionTableProps) {
  const { t } = useTranslation();
  const [toEnd, setToEnd] = useState<FullMcpConnectionFragment | null>(null);
  const [isEndOpen, setIsEndOpen] = useState(false);
  const tableRef = useRef<HTMLDivElement>(null);
  const hasEnded = useRef(false);
  const [endConnection, { loading: ending, client }] = useMutation(
    EndMcpConnectionDocument,
    { refetchQueries: [refetchQuery] }
  );

  const end = async (id: string) => {
    try {
      await endConnection({ variables: { id } });
      hasEnded.current = true;
      enqueueSnackbar(t('mcpConnections.ended'), { variant: 'success' });
    } catch (error) {
      enqueueSnackbar(humanizeError(error), {
        variant: 'error',
        autoHideDuration: 8000,
      });
      void client.refetchQueries({ include: [refetchQuery] });
    } finally {
      setIsEndOpen(false);
    }
  };

  const personOf = ({ userName, userEmail }: FullMcpConnectionFragment) =>
    userName || userEmail;

  const date = (
    id: 'createdAt' | 'lastUsedAt' | 'expiresAt'
  ): DataTableColumn<FullMcpConnectionFragment> => ({
    id,
    label: t(`mcpConnections.${id}`),
    width: 230,
    align: 'left',
    render: row => t('mcpConnections.date', { date: new Date(row[id]) }),
  });

  return (
    <>
      <TableWrapper
        ref={tableRef}
        tabIndex={-1}
      >
        <DataTable
          storageKey={showPerson ? 'mcpConnections' : 'myMcpConnections'}
          data={[...connections]}
          loading={loading}
          emptyMessage={t(
            failed ? 'mcpConnections.loadFailed'
            : showPerson ? 'mcpConnections.emptyAll'
            : 'mcpConnections.empty'
          )}
          columns={[
            ...(showPerson ?
              [
                {
                  id: 'person',
                  alwaysVisible: true,
                  label: t('mcpConnections.person'),
                  width: 260,
                  align: 'left' as const,
                  render: (row: FullMcpConnectionFragment) => (
                    <>
                      <span>{row.userName}</span> <span>({row.userEmail})</span>
                    </>
                  ),
                },
              ]
            : []),
            {
              id: 'client',
              alwaysVisible: true,
              label: t('mcpConnections.client'),
              width: 240,
              align: 'left',
              render: row => (
                <>
                  {row.clientPausedAt && (
                    <Tooltip
                      title={t('mcpConnections.pausedSince', {
                        date: new Date(row.clientPausedAt),
                      })}
                    >
                      <Chip
                        size="small"
                        color="warning"
                        tabIndex={0}
                        sx={{ mr: 1 }}
                        label={t('mcpConnections.paused')}
                      />
                    </Tooltip>
                  )}
                  {row.clientName}
                </>
              ),
            },
            {
              id: 'access',
              alwaysVisible: true,
              label: t('mcpConnections.access'),
              width: 240,
              align: 'left',
              render: row => <AccessLabel access={row.access} />,
            },
            {
              id: 'privacyMode',
              label: t('mcpConnections.privacyMode'),
              width: 190,
              align: 'left',
              render: row =>
                t(
                  row.privacyMode ?
                    'mcpConnections.privacyOn'
                  : 'mcpConnections.privacyOff'
                ),
            },
            date('createdAt'),
            date('lastUsedAt'),
            date('expiresAt'),
            {
              id: 'action',
              label: t('action'),
              width: 100,
              align: 'center',
              fixed: true,
              render: row => (
                <IconButtonTooltip caption={t('mcpConnections.end')}>
                  <IconButton
                    size="small"
                    color="error"
                    aria-label={
                      showPerson ?
                        t('mcpConnections.endForPerson', {
                          client: row.clientName,
                          person: personOf(row),
                        })
                      : t('mcpConnections.endFor', { client: row.clientName })
                    }
                    onClick={() => {
                      setToEnd(row);
                      setIsEndOpen(true);
                    }}
                  >
                    <MdLinkOff />
                  </IconButton>
                </IconButtonTooltip>
              ),
            },
          ]}
        />
      </TableWrapper>

      <Dialog
        open={isEndOpen}
        onClose={ending ? undefined : () => setIsEndOpen(false)}
        slotProps={{
          transition: {
            onExited: () => {
              if (hasEnded.current) {
                hasEnded.current = false;
                tableRef.current?.focus();
              }
            },
          },
        }}
      >
        <DialogTitle>{t('mcpConnections.endTitle')}</DialogTitle>

        <DialogContent sx={{ overflowWrap: 'anywhere' }}>
          {showPerson ?
            t('mcpConnections.endTextOther', {
              client: toEnd?.clientName,
              person: toEnd && personOf(toEnd),
            })
          : t('mcpConnections.endText', { client: toEnd?.clientName })}
        </DialogContent>

        <DialogActions>
          <Button
            variant="text"
            disabled={ending}
            onClick={() => setIsEndOpen(false)}
          >
            {t('mcpClients.panels.cancel')}
          </Button>

          <Button
            variant="contained"
            color="error"
            loading={ending}
            onClick={() => isEndOpen && toEnd && end(toEnd.id)}
          >
            {t('mcpConnections.end')}
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
