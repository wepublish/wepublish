import { useMutation, useQuery } from '@apollo/client/react';
import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Switch,
  Tab,
  Tabs,
  Typography,
} from '@mui/material';
import {
  type EditorialAgentRuleFragment,
  type EditorialSubAgentFragment,
  DeleteEditorialSubAgentDocument,
  EditorialAgentDocument,
  EditorialAgentProvidersDocument,
  UpdateEditorialSubAgentDocument,
} from '@wepublish/editor/api';
import {
  CanGetEditorialAgent,
  CanUpdateEditorialAgent,
} from '@wepublish/permissions';
import {
  createCheckedPermissionComponent,
  DataTable,
  DescriptionList,
  DescriptionListItem,
  enqueueSnackbar,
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
  useHasPermission,
  useTabPanel,
} from '@wepublish/ui/editor';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MdAdd, MdDelete, MdSettings } from 'react-icons/md';
import { Link as RouterLink, useLocation } from 'react-router-dom';

import { EditorialAgentRuleDrawer } from './editorial-agent-rule-drawer';
import { EditorialAgentRuleList } from './editorial-agent-rule-list';
import { EditorialAgentSettingsDrawer } from './editorial-agent-settings-drawer';
import {
  editorialAgentRoutes,
  editorialAgentRuleRoutes,
} from './editorial-agent.view';
import { EditorialSubAgentDrawer } from './editorial-sub-agent-drawer';

const writePermissions = [CanUpdateEditorialAgent.id];

const noSubAgents: EditorialSubAgentFragment[] = [];
const noRules: EditorialAgentRuleFragment[] = [];

type AgentTab = 'subAgents' | 'rules';

const AI_INTEGRATIONS_PATH = '/integrations/ai';

const onErrorToast = (error: Error) => {
  enqueueSnackbar(humanizeError(error), {
    variant: 'error',
    autoHideDuration: 8000,
  });
};

function EditorialAgentList() {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const deleteTitleId = useId();
  const canUpdate = useHasPermission(writePermissions);
  const tab: AgentTab =
    pathname.startsWith(editorialAgentRuleRoutes.list) ? 'rules' : 'subAgents';
  const { tabProps, panelProps } = useTabPanel(tab);
  const [subAgentToDelete, setSubAgentToDelete] =
    useState<EditorialSubAgentFragment>();
  const [isDeleteDialogOpen, setDeleteDialogOpen] = useState(false);

  const { data, loading } = useQuery(EditorialAgentDocument);
  const { data: providerData } = useQuery(EditorialAgentProvidersDocument);

  const [updateSubAgent] = useMutation(UpdateEditorialSubAgentDocument, {
    onError: onErrorToast,
  });
  const [deleteSubAgent, { loading: isDeleting }] = useMutation(
    DeleteEditorialSubAgentDocument,
    {
      refetchQueries: [EditorialAgentDocument],
      awaitRefetchQueries: true,
      onError: onErrorToast,
      onCompleted: () => {
        enqueueSnackbar(t('toast.deletedSuccess'), {
          variant: 'success',
          autoHideDuration: 3000,
        });
      },
    }
  );

  const subAgents = data?.editorialAgent.subAgents ?? noSubAgents;
  const rules = data?.editorialAgent.rules ?? noRules;
  const providers = providerData?.editorialAgentProviders;
  const chosenProvider = providers?.find(
    ({ id }) => id === data?.editorialAgent.providerId
  );
  const canAnswer =
    chosenProvider ?
      chosenProvider.configured
    : (providers?.some(({ configured }) => configured) ?? true);

  const toggle = ({
    __typename,
    id,
    name,
    description,
    prompt,
    active,
    usePreviousPublications,
    ...rest
  }: EditorialSubAgentFragment) =>
    updateSubAgent({
      variables: {
        id,
        name,
        description: description ?? null,
        prompt,
        active: !active,
        usePreviousPublications,
      },
      optimisticResponse: {
        __typename: 'Mutation',
        updateEditorialSubAgent: {
          __typename,
          id,
          name,
          description,
          prompt,
          active: !active,
          usePreviousPublications,
          ...rest,
        },
      },
    });

  return (
    <>
      <ListViewContainer>
        <ListViewHeader>
          <PageTitle>{t('editorialAgent.title')}</PageTitle>
        </ListViewHeader>

        <ListViewActions>
          <Button
            component={RouterLink}
            to={editorialAgentRoutes.settings}
            variant="outlined"
            startIcon={<MdSettings />}
          >
            {t('editorialAgent.settings')}
          </Button>

          <PermissionControl qualifyingPermissions={writePermissions}>
            {tab === 'rules' ?
              <Button
                component={RouterLink}
                to={editorialAgentRuleRoutes.create}
                variant="contained"
                startIcon={<MdAdd />}
                disabled={loading}
              >
                {t('editorialAgent.rule.create')}
              </Button>
            : <Button
                component={RouterLink}
                to={editorialAgentRoutes.create}
                variant="contained"
                startIcon={<MdAdd />}
                disabled={loading}
              >
                {t('editorialAgent.subAgent.create')}
              </Button>
            }
          </PermissionControl>
        </ListViewActions>
      </ListViewContainer>

      <Typography
        variant="body2"
        sx={{ color: 'text.secondary', maxWidth: '80ch', marginBottom: 3 }}
      >
        {t('editorialAgent.intro')}
      </Typography>

      {!canAnswer && (
        <Alert
          severity="warning"
          sx={{ marginBottom: 3 }}
          action={
            <Button
              component={RouterLink}
              to={AI_INTEGRATIONS_PATH}
              color="inherit"
              size="small"
            >
              {t('editorialAgent.openIntegrations')}
            </Button>
          }
        >
          {t('editorialAgent.noProvider')}
        </Alert>
      )}

      <Tabs
        value={tab}
        sx={{ marginBottom: 3, flexShrink: 0 }}
      >
        <Tab
          value="subAgents"
          component={RouterLink}
          to={editorialAgentRoutes.list}
          label={t('editorialAgent.subAgent.tab')}
          {...tabProps('subAgents')}
        />

        <Tab
          value="rules"
          component={RouterLink}
          to={editorialAgentRuleRoutes.list}
          label={t('editorialAgent.rule.tab', { count: rules.length })}
          {...tabProps('rules')}
        />
      </Tabs>

      {tab === 'rules' ?
        <div
          {...panelProps}
          style={{ display: 'contents' }}
        >
          <EditorialAgentRuleList
            rules={rules}
            loading={loading}
            canUpdate={canUpdate}
          />
        </div>
      : <TableWrapper {...panelProps}>
          <DataTable
            storageKey="editorialSubAgents"
            data={subAgents}
            loading={loading}
            columns={[
              {
                id: 'name',
                alwaysVisible: true,
                label: t('editorialAgent.subAgent.name'),
                width: 260,
                align: 'left',
                render: rowData => (
                  <Link to={`/editorial-agent/edit/${rowData.id}`}>
                    {rowData.name}
                  </Link>
                ),
              },
              {
                id: 'description',
                label: t('editorialAgent.subAgent.description'),
                width: 460,
                align: 'left',
                render: rowData => rowData.description,
              },
              {
                id: 'active',
                label: t('editorialAgent.subAgent.active'),
                width: 110,
                align: 'center',
                render: rowData => (
                  <Switch
                    checked={rowData.active}
                    disabled={!canUpdate}
                    onChange={() => toggle(rowData)}
                    slotProps={{
                      input: {
                        'aria-label': `${t('editorialAgent.subAgent.active')}: ${rowData.name}`,
                      },
                    }}
                  />
                ),
              },
              {
                id: 'action',
                label: t('action'),
                width: 100,
                align: 'center',
                fixed: true,
                render: rowData => (
                  <PermissionControl qualifyingPermissions={writePermissions}>
                    <IconButtonTooltip caption={t('delete')}>
                      <IconButton
                        aria-label={`${t('delete')} ${rowData.name}`}
                        size="small"
                        color="error"
                        onClick={() => {
                          setSubAgentToDelete(rowData);
                          setDeleteDialogOpen(true);
                        }}
                      >
                        <MdDelete />
                      </IconButton>
                    </IconButtonTooltip>
                  </PermissionControl>
                ),
              },
            ]}
          />
        </TableWrapper>
      }

      <Dialog
        open={isDeleteDialogOpen}
        onClose={() => setDeleteDialogOpen(false)}
        aria-labelledby={deleteTitleId}
        fullWidth
        maxWidth="xs"
      >
        <DialogTitle id={deleteTitleId}>
          {t('editorialAgent.subAgent.deleteTitle')}
        </DialogTitle>

        <DialogContent>
          <DescriptionList>
            <DescriptionListItem label={t('editorialAgent.subAgent.name')}>
              {subAgentToDelete?.name}
            </DescriptionListItem>
          </DescriptionList>

          <Typography
            variant="body2"
            sx={{ color: 'text.secondary', marginTop: 2 }}
          >
            {t('editorialAgent.subAgent.deleteBody')}
          </Typography>
        </DialogContent>

        <DialogActions>
          <Button
            variant="text"
            onClick={() => setDeleteDialogOpen(false)}
          >
            {t('cancel')}
          </Button>

          <Button
            variant="contained"
            color="error"
            disabled={isDeleting}
            onClick={async () => {
              if (!subAgentToDelete) {
                return;
              }

              await deleteSubAgent({
                variables: { id: subAgentToDelete.id },
              });
              setDeleteDialogOpen(false);
            }}
          >
            {t('delete')}
          </Button>
        </DialogActions>
      </Dialog>

      <EditorialSubAgentDrawer />
      <EditorialAgentRuleDrawer />
      <EditorialAgentSettingsDrawer />
    </>
  );
}

const CheckedPermissionComponent = createCheckedPermissionComponent([
  CanGetEditorialAgent.id,
  CanUpdateEditorialAgent.id,
])(EditorialAgentList);
export { CheckedPermissionComponent as EditorialAgentList };
