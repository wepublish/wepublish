import styled from '@emotion/styled';
import { useApolloClient, useMutation, useQuery } from '@apollo/client/react';
import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  IconButton,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
} from '@mui/material';
import {
  AddNewsletterSubscriberDocument,
  type FullNewsletterSubscriberFragment,
  type FullUserFragment,
  NewsletterSubscriberCountsDocument,
  NewsletterSubscriberDocument,
  type NewsletterSubscriberFilter,
  NewsletterSubscriberSource,
  NewsletterSubscribersDocument,
  NewsletterSubscriberStatus,
  RemoveNewsletterSubscriberDocument,
} from '@wepublish/editor/api';
import {
  DataTable,
  type DataTableColumn,
  enqueueSnackbar,
  humanizeError,
  IconButtonTooltip,
  Pagination,
  TableWrapper,
  useHasPermission,
  UserSearch,
  useTableExportQuery,
} from '@wepublish/ui/editor';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MdAdd, MdPersonAdd, MdPersonRemove } from 'react-icons/md';

import { updateSubscriberPermissions } from './newsletter-permissions';

const ALL = 'all';

type StatusFilter = NewsletterSubscriberStatus | typeof ALL;

type NewsletterSubscriberListProps = {
  listId: string;
  requiresSubscription: boolean;
};

type OptOut = {
  userId: string;
  unsubscribedAt: string;
};

export const NewsletterSubscriberToolbar = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: ${({ theme }) => theme.spacing(2)};
  margin-bottom: ${({ theme }) => theme.spacing(2)};
`;

const statusLabels: Record<NewsletterSubscriberStatus, string> = {
  [NewsletterSubscriberStatus.Subscribed]:
    'newsletter.subscribers.statusSubscribed',
  [NewsletterSubscriberStatus.Pending]: 'newsletter.subscribers.statusPending',
  [NewsletterSubscriberStatus.Unsubscribed]:
    'newsletter.subscribers.statusUnsubscribed',
};

const sourceLabels: Record<NewsletterSubscriberSource, string> = {
  [NewsletterSubscriberSource.Self]: 'newsletter.subscribers.sourceSelf',
  [NewsletterSubscriberSource.Auto]: 'newsletter.subscribers.sourceAuto',
  [NewsletterSubscriberSource.Editor]: 'newsletter.subscribers.sourceEditor',
  [NewsletterSubscriberSource.Import]: 'newsletter.subscribers.sourceImport',
};

const REFRESH = ['NewsletterSubscribers', 'NewsletterSubscriberCounts'];

const formatDate = (date: string | null) =>
  date ? new Date(date).toLocaleDateString() : '–';

const fullName = ({ user }: FullNewsletterSubscriberFragment) =>
  [user.firstName, user.name].filter(Boolean).join(' ');

const optOutOf = ({
  status,
  unsubscribedAt,
  user,
}: FullNewsletterSubscriberFragment): OptOut | undefined =>
  status === NewsletterSubscriberStatus.Unsubscribed && unsubscribedAt ?
    { userId: user.id, unsubscribedAt }
  : undefined;

const showError = (error: unknown) => {
  enqueueSnackbar(humanizeError(error), {
    variant: 'error',
    autoHideDuration: 8000,
  });
};

export function NewsletterSubscriberList({
  listId,
  requiresSubscription,
}: NewsletterSubscriberListProps) {
  const { t } = useTranslation();
  const client = useApolloClient();
  const canUpdate = useHasPermission(updateSubscriberPermissions);

  const [status, setStatus] = useState<StatusFilter>(ALL);
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const [adding, setAdding] = useState(false);
  const [userToAdd, setUserToAdd] = useState<FullUserFragment | null>(null);
  const [optOut, setOptOut] = useState<OptOut>();

  const filter: NewsletterSubscriberFilter = {
    ...(status === ALL ? {} : { status }),
    ...(q ? { q } : {}),
  };

  const { data, loading } = useQuery(NewsletterSubscribersDocument, {
    variables: { listId, filter, take: limit, skip: (page - 1) * limit },
  });
  const { data: countData } = useQuery(NewsletterSubscriberCountsDocument, {
    variables: { listId },
  });
  const exportSubscribers = useTableExportQuery(
    NewsletterSubscribersDocument,
    { listId, filter },
    result => result.newsletterSubscribers
  );
  const [addSubscriber] = useMutation(AddNewsletterSubscriberDocument, {
    refetchQueries: REFRESH,
  });
  const [removeSubscriber] = useMutation(RemoveNewsletterSubscriberDocument, {
    refetchQueries: REFRESH,
  });

  const counts = countData?.newsletterSubscriberCounts;
  const subscribed = counts?.subscribed ?? 0;
  const pending = counts?.pending ?? 0;
  const unsubscribed = counts?.unsubscribed ?? 0;
  const totalCount = data?.newsletterSubscribers.totalCount ?? 0;

  const add = async (userId: string, force: boolean) => {
    const result = await addSubscriber({
      variables: { listId, userId, force },
    }).catch(showError);

    if (!result) {
      return;
    }

    const receiving = result.data?.addNewsletterSubscriber.receiving;

    if (requiresSubscription && !receiving) {
      enqueueSnackbar(t('newsletter.subscribers.addedNotReceiving'), {
        variant: 'warning',
        autoHideDuration: 8000,
      });
    } else {
      enqueueSnackbar(t('newsletter.subscribers.added'), {
        variant: 'success',
        autoHideDuration: 3000,
      });
    }
  };

  const confirmAdd = async () => {
    const userId = userToAdd?.id;

    setAdding(false);
    setUserToAdd(null);

    if (!userId) {
      return;
    }

    const result = await client
      .query({
        query: NewsletterSubscriberDocument,
        variables: { listId, userId },
        fetchPolicy: 'network-only',
      })
      .catch(showError);

    if (!result) {
      return;
    }

    const existing = result.data?.newsletterSubscriber;
    const existingOptOut = existing ? optOutOf(existing) : undefined;

    if (existingOptOut) {
      setOptOut({ ...existingOptOut, userId });

      return;
    }

    await add(userId, false);
  };

  const confirmReAdd = async () => {
    if (!optOut) {
      return;
    }

    const { userId } = optOut;

    setOptOut(undefined);
    await add(userId, true);
  };

  const remove = async (userId: string) => {
    const result = await removeSubscriber({
      variables: { listId, userId },
    }).catch(showError);

    if (!result) {
      return;
    }

    enqueueSnackbar(t('newsletter.subscribers.removed'), {
      variant: 'success',
      autoHideDuration: 3000,
    });
  };

  const columns: DataTableColumn<FullNewsletterSubscriberFragment>[] = [
    {
      id: 'name',
      alwaysVisible: true,
      label: t('newsletter.subscribers.name'),
      width: 200,
      render: fullName,
    },
    {
      id: 'email',
      label: t('newsletter.subscribers.email'),
      width: 250,
      render: subscriber => subscriber.user.email,
    },
    {
      id: 'status',
      label: t('newsletter.subscribers.status'),
      width: 130,
      render: subscriber => t(statusLabels[subscriber.status]),
    },
    {
      id: 'source',
      label: t('newsletter.subscribers.source'),
      width: 130,
      render: subscriber => t(sourceLabels[subscriber.source]),
    },
    {
      id: 'subscribedAt',
      label: t('newsletter.subscribers.subscribedAt'),
      width: 130,
      render: subscriber => formatDate(subscriber.subscribedAt),
    },
    {
      id: 'unsubscribedAt',
      label: t('newsletter.subscribers.unsubscribedAt'),
      width: 130,
      render: subscriber => formatDate(subscriber.unsubscribedAt),
    },
    ...(requiresSubscription ?
      [
        {
          id: 'receiving',
          label: t('newsletter.subscribers.receiving'),
          width: 130,
          render: (subscriber: FullNewsletterSubscriberFragment) =>
            subscriber.receiving ? t('yes') : t('no'),
        },
      ]
    : []),
    ...(canUpdate ?
      [
        {
          id: 'action',
          label: t('action'),
          width: 100,
          align: 'center' as const,
          fixed: true,
          exportValue: false as const,
          render: (subscriber: FullNewsletterSubscriberFragment) => {
            const rowOptOut = optOutOf(subscriber);

            return rowOptOut ?
                <IconButtonTooltip caption={t('newsletter.subscribers.reAdd')}>
                  <IconButton
                    aria-label={t('newsletter.subscribers.reAdd')}
                    size="small"
                    onClick={() => setOptOut(rowOptOut)}
                  >
                    <MdPersonAdd />
                  </IconButton>
                </IconButtonTooltip>
              : <IconButtonTooltip caption={t('newsletter.subscribers.remove')}>
                  <IconButton
                    aria-label={t('newsletter.subscribers.remove')}
                    color="error"
                    size="small"
                    onClick={() => remove(subscriber.user.id)}
                  >
                    <MdPersonRemove />
                  </IconButton>
                </IconButtonTooltip>;
          },
        },
      ]
    : []),
  ];

  return (
    <>
      <NewsletterSubscriberToolbar>
        <ToggleButtonGroup
          exclusive
          size="small"
          aria-label={t('newsletter.subscribers.status')}
          value={status}
          onChange={(_event, next: StatusFilter | null) => {
            if (next) {
              setStatus(next);
              setPage(1);
            }
          }}
        >
          <ToggleButton value={ALL}>
            {t('newsletter.subscribers.filterAll', {
              count: subscribed + pending + unsubscribed,
            })}
          </ToggleButton>
          <ToggleButton value={NewsletterSubscriberStatus.Subscribed}>
            {t('newsletter.subscribers.filterSubscribed', {
              count: subscribed,
            })}
          </ToggleButton>
          <ToggleButton value={NewsletterSubscriberStatus.Pending}>
            {t('newsletter.subscribers.filterPending', { count: pending })}
          </ToggleButton>
          <ToggleButton value={NewsletterSubscriberStatus.Unsubscribed}>
            {t('newsletter.subscribers.filterUnsubscribed', {
              count: unsubscribed,
            })}
          </ToggleButton>
        </ToggleButtonGroup>

        <TextField
          type="search"
          size="small"
          label={t('newsletter.subscribers.search')}
          value={q}
          onChange={event => {
            setQ(event.target.value);
            setPage(1);
          }}
        />

        {canUpdate && (
          <Button
            variant="contained"
            startIcon={<MdAdd />}
            onClick={() => setAdding(true)}
            sx={{ marginLeft: 'auto' }}
          >
            {t('newsletter.subscribers.add')}
          </Button>
        )}
      </NewsletterSubscriberToolbar>

      <TableWrapper>
        <DataTable
          storageKey="newsletterSubscribers"
          data={data?.newsletterSubscribers.nodes ?? []}
          loading={loading}
          getRowId={subscriber => subscriber.id}
          columns={columns}
          exportRows={exportSubscribers}
          exportTotalCount={totalCount}
          exportFilename="newsletter-subscribers"
        />

        <Pagination
          state={{
            page,
            limit,
            setPage,
            setLimit: next => {
              setLimit(next);
              setPage(1);
            },
          }}
          totalCount={totalCount}
        />
      </TableWrapper>

      <Dialog
        open={adding}
        fullWidth
        maxWidth="sm"
        onClose={() => setAdding(false)}
      >
        <DialogTitle>{t('newsletter.subscribers.addTitle')}</DialogTitle>
        <DialogContent>
          <UserSearch
            name="user"
            label={t('newsletter.subscribers.addUser')}
            user={userToAdd}
            onUpdateUser={user => setUserToAdd(user ?? null)}
          />
        </DialogContent>
        <DialogActions>
          <Button
            variant="text"
            onClick={() => setAdding(false)}
          >
            {t('cancel')}
          </Button>
          <Button
            variant="contained"
            disabled={!userToAdd}
            onClick={confirmAdd}
          >
            {t('newsletter.subscribers.addConfirm')}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog
        open={Boolean(optOut)}
        fullWidth
        maxWidth="xs"
        onClose={() => setOptOut(undefined)}
      >
        <DialogTitle>{t('newsletter.subscribers.reAddTitle')}</DialogTitle>
        <DialogContent>
          <DialogContentText>
            {t('newsletter.subscribers.reAddBody', {
              date: formatDate(optOut?.unsubscribedAt ?? null),
            })}
          </DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button
            variant="text"
            onClick={() => setOptOut(undefined)}
          >
            {t('cancel')}
          </Button>
          <Button
            variant="contained"
            onClick={confirmReAdd}
          >
            {t('newsletter.subscribers.reAddConfirm')}
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
