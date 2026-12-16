import { useMutation, useQuery } from '@apollo/client/react';
import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  IconButton,
} from '@mui/material';
import {
  DeleteNewsletterListDocument,
  type FullNewsletterListFragment,
  NewsletterListsDocument,
} from '@wepublish/editor/api';
import {
  DataTable,
  type DataTableColumn,
  enqueueSnackbar,
  humanizeError,
  IconButtonTooltip,
  Link,
  ListViewActions,
  ListViewContainer,
  ListViewHeader,
  PageTitle,
  PermissionControl,
  TableWrapper,
  useHasPermission,
} from '@wepublish/ui/editor';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MdAdd, MdDelete } from 'react-icons/md';
import { Link as RouterLink } from 'react-router-dom';

import {
  createListPermissions,
  deleteListPermissions,
  readListPermissions,
} from './newsletter-permissions';

const showError = (error: unknown) => {
  enqueueSnackbar(humanizeError(error), {
    variant: 'error',
    autoHideDuration: 8000,
  });
};

export const NewsletterListTable = () => {
  const { t } = useTranslation();
  const canCreate = useHasPermission(createListPermissions);
  const canDelete = useHasPermission(deleteListPermissions);
  const [listToDelete, setListToDelete] =
    useState<FullNewsletterListFragment>();
  const { data, loading } = useQuery(NewsletterListsDocument);
  const [deleteNewsletterList] = useMutation(DeleteNewsletterListDocument, {
    refetchQueries: ['NewsletterLists'],
  });

  const yesNo = (value: boolean) => (value ? t('yes') : t('no'));

  const confirmDelete = async () => {
    const list = listToDelete;

    setListToDelete(undefined);

    if (!list) {
      return;
    }

    const result = await deleteNewsletterList({
      variables: { id: list.id },
    }).catch(showError);

    if (!result) {
      return;
    }

    enqueueSnackbar(t('toast.deletedSuccess'), {
      variant: 'success',
      autoHideDuration: 3000,
    });
  };

  const columns: DataTableColumn<FullNewsletterListFragment>[] = [
    {
      id: 'name',
      alwaysVisible: true,
      label: t('newsletter.overview.name'),
      width: 250,
      render: list => (
        <Link to={`/newsletters/edit/${list.id}`}>{list.name}</Link>
      ),
    },
    {
      id: 'slug',
      label: t('newsletter.overview.slug'),
      width: 200,
      render: list => list.slug,
    },
    {
      id: 'access',
      label: t('newsletter.overview.access'),
      width: 180,
      render: list =>
        list.requiresSubscription ?
          t('newsletter.overview.subscribersOnly')
        : t('newsletter.overview.everyone'),
    },
    {
      id: 'autoSubscribe',
      label: t('newsletter.overview.autoSubscribe'),
      width: 140,
      render: list =>
        list.requiresSubscription ? yesNo(list.autoSubscribe) : '–',
    },
    {
      id: 'active',
      label: t('newsletter.overview.active'),
      width: 100,
      render: list => yesNo(list.active),
    },
    ...(canDelete ?
      [
        {
          id: 'action',
          label: t('action'),
          width: 100,
          align: 'center' as const,
          fixed: true,
          render: (list: FullNewsletterListFragment) => (
            <IconButtonTooltip caption={t('delete')}>
              <IconButton
                aria-label={t('delete')}
                color="error"
                size="small"
                onClick={() => setListToDelete(list)}
              >
                <MdDelete />
              </IconButton>
            </IconButtonTooltip>
          ),
        },
      ]
    : []),
  ];

  return (
    <>
      <ListViewContainer>
        <ListViewHeader>
          <PageTitle>{t('newsletter.overview.title')}</PageTitle>
        </ListViewHeader>

        {canCreate ?
          <ListViewActions>
            <Button
              component={RouterLink}
              to="/newsletters/create"
              variant="contained"
              startIcon={<MdAdd />}
            >
              {t('newsletter.overview.create')}
            </Button>
          </ListViewActions>
        : null}
      </ListViewContainer>

      <TableWrapper>
        <DataTable
          storageKey="newsletterLists"
          data={data?.newsletterLists ?? []}
          loading={loading}
          columns={columns}
        />
      </TableWrapper>

      <Dialog
        open={listToDelete !== undefined}
        maxWidth="xs"
        fullWidth
        onClose={() => setListToDelete(undefined)}
      >
        <DialogTitle>{t('newsletter.overview.deleteTitle')}</DialogTitle>
        <DialogContent>
          <DialogContentText>
            {t('newsletter.overview.deleteBody', {
              list: listToDelete?.name ?? '',
            })}
          </DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button
            variant="text"
            onClick={() => setListToDelete(undefined)}
          >
            {t('cancel')}
          </Button>
          <Button
            variant="contained"
            color="error"
            onClick={confirmDelete}
          >
            {t('newsletter.overview.deleteConfirm')}
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
};

export const NewsletterListOverview = () => (
  <PermissionControl
    qualifyingPermissions={readListPermissions}
    showRejectionMessage
  >
    <NewsletterListTable />
  </PermissionControl>
);
