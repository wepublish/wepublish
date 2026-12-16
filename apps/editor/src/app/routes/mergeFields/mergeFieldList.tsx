import { useMutation, useQuery } from '@apollo/client/react';
import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Typography,
} from '@mui/material';
import {
  type FullNewsletterMergeFieldFragment,
  DeleteNewsletterMergeFieldDefinitionDocument,
  NewsletterMergeFieldDefinitionsDocument,
} from '@wepublish/editor/api';
import {
  CanGetMailchimpSyncSettings,
  CanGetNewsletterCampaigns,
  CanUpdateMailchimpSyncSettings,
} from '@wepublish/permissions';
import {
  createCheckedPermissionComponent,
  DataTable,
  DescriptionList,
  DescriptionListItem,
  humanizeError,
  IconButton,
  IconButtonTooltip,
  Link,
  ListViewActions,
  ListViewContainer,
  ListViewHeader,
  PageTitle,
  PermissionControl,
  TableWrapper,
} from '@wepublish/ui/editor';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MdAdd, MdDelete } from 'react-icons/md';
import { Link as RouterLink } from 'react-router-dom';

import { mergeFieldEditPath, mergeFieldRoutes } from './mergeField.view';
import { MergeFieldDrawer } from './mergeFieldDrawer';

const writePermissions = [CanUpdateMailchimpSyncSettings.id];

const noDefinitions: FullNewsletterMergeFieldFragment[] = [];

export const mergeTagOf = (tag: string) => `*|${tag}|*`;

function MergeFieldList() {
  const { t } = useTranslation();
  const [toDelete, setToDelete] = useState<FullNewsletterMergeFieldFragment>();

  const { data, loading, error } = useQuery(
    NewsletterMergeFieldDefinitionsDocument
  );
  const definitions = data?.newsletterMergeFieldDefinitions ?? noDefinitions;

  const [deleteMergeField, deletion] = useMutation(
    DeleteNewsletterMergeFieldDefinitionDocument,
    { refetchQueries: [NewsletterMergeFieldDefinitionsDocument] }
  );

  const closeDeletion = () => {
    setToDelete(undefined);
    deletion.reset();
  };

  return (
    <>
      <ListViewContainer>
        <ListViewHeader>
          <PageTitle>{t('mergeFields.title')}</PageTitle>
        </ListViewHeader>

        <PermissionControl qualifyingPermissions={writePermissions}>
          <ListViewActions>
            <Button
              component={RouterLink}
              to={mergeFieldRoutes.create}
              variant="contained"
              startIcon={<MdAdd />}
            >
              {t('mergeFields.createNew')}
            </Button>
          </ListViewActions>
        </PermissionControl>
      </ListViewContainer>

      <Typography
        variant="body2"
        color="text.secondary"
        sx={{ mb: 2 }}
      >
        {t('mergeFields.intro')}
      </Typography>

      {error && (
        <Alert
          severity="error"
          sx={{ mb: 2 }}
        >
          {humanizeError(error, t)}
        </Alert>
      )}

      <TableWrapper>
        <DataTable
          storageKey="merge-fields"
          data={definitions}
          loading={loading}
          columns={[
            {
              id: 'position',
              label: t('mergeFields.columns.position'),
              width: 70,
              align: 'right',
              render: definition => definition.position + 1,
            },
            {
              id: 'tag',
              alwaysVisible: true,
              label: t('mergeFields.columns.tag'),
              width: 160,
              render: definition => (
                <Link to={mergeFieldEditPath(definition.id)}>
                  <code>{mergeTagOf(definition.tag)}</code>
                </Link>
              ),
              exportValue: definition => mergeTagOf(definition.tag),
            },
            {
              id: 'label',
              label: t('mergeFields.columns.label'),
              width: 200,
              render: definition => definition.label,
            },
            {
              id: 'expression',
              label: t('mergeFields.columns.expression'),
              width: 260,
              render: definition => <code>{definition.expression}</code>,
              exportValue: definition => definition.expression,
            },
            {
              id: 'fallback',
              label: t('mergeFields.columns.fallback'),
              width: 140,
              render: definition => definition.fallback,
            },
            {
              id: 'action',
              label: t('action'),
              width: 80,
              align: 'center',
              fixed: true,
              render: definition => (
                <PermissionControl qualifyingPermissions={writePermissions}>
                  <IconButtonTooltip caption={t('delete')}>
                    <IconButton
                      color="error"
                      size="small"
                      aria-label={t('delete')}
                      onClick={() => setToDelete(definition)}
                    >
                      <MdDelete />
                    </IconButton>
                  </IconButtonTooltip>
                </PermissionControl>
              ),
              exportValue: false,
            },
          ]}
        />
      </TableWrapper>

      <Dialog
        fullWidth
        open={toDelete !== undefined}
        maxWidth="sm"
        onClose={closeDeletion}
      >
        <DialogTitle>{t('mergeFields.deleteTitle')}</DialogTitle>

        <DialogContent>
          <Typography
            variant="body2"
            gutterBottom
          >
            {t('mergeFields.deleteText')}
          </Typography>

          <DescriptionList>
            <DescriptionListItem label={t('mergeFields.columns.tag')}>
              {toDelete ? mergeTagOf(toDelete.tag) : ''}
            </DescriptionListItem>
            <DescriptionListItem label={t('mergeFields.columns.label')}>
              {toDelete?.label}
            </DescriptionListItem>
          </DescriptionList>

          {deletion.error && (
            <Alert
              severity="error"
              sx={{ mt: 2 }}
            >
              {humanizeError(deletion.error, t)}
            </Alert>
          )}
        </DialogContent>

        <DialogActions>
          <Button
            variant="text"
            onClick={closeDeletion}
          >
            {t('cancel')}
          </Button>

          <Button
            variant="contained"
            color="error"
            disabled={deletion.loading}
            onClick={async () => {
              if (!toDelete) {
                return;
              }

              try {
                await deleteMergeField({ variables: { id: toDelete.id } });
                closeDeletion();
              } catch {
                // shown in the dialog through `deletion.error`
              }
            }}
          >
            {t('confirm')}
          </Button>
        </DialogActions>
      </Dialog>

      <MergeFieldDrawer />
    </>
  );
}

const CheckedPermissionComponent = createCheckedPermissionComponent([
  CanGetMailchimpSyncSettings.id,
  CanGetNewsletterCampaigns.id,
])(MergeFieldList);

export { CheckedPermissionComponent as MergeFieldList };
