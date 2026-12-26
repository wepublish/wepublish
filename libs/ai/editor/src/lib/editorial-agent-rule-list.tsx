import { useMutation } from '@apollo/client/react';
import styled from '@emotion/styled';
import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Switch,
  Typography,
} from '@mui/material';
import {
  type EditorialAgentRuleFragment,
  DeleteEditorialAgentRuleDocument,
  EditorialAgentDocument,
  UpdateEditorialAgentRuleDocument,
} from '@wepublish/editor/api';
import {
  enqueueSnackbar,
  humanizeError,
  IconButton,
  IconButtonTooltip,
} from '@wepublish/ui/editor';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MdDelete, MdEdit } from 'react-icons/md';
import { Link as RouterLink } from 'react-router-dom';

type RuleAuthor = EditorialAgentRuleFragment['createdBy'];
type RuleApiToken = EditorialAgentRuleFragment['createdByApiToken'];

export const RuleListWrapper = styled.div`
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
`;

export const RuleListItems = styled.ul`
  display: grid;
  gap: ${({ theme }) => theme.spacing(1.5)};
  max-width: 110ch;
  margin: 0;
  padding: 0;
  list-style: none;
`;

export const RuleListItem = styled.li`
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: ${({ theme }) => theme.spacing(2)};
  padding: ${({ theme }) => theme.spacing(1.5, 2)};
  border: 1px solid ${({ theme }) => theme.vars.palette.divider};
  border-radius: ${({ theme }) => theme.shape.borderRadius}px;
  background-color: ${({ theme }) => theme.vars.palette.background.paper};

  &[data-inactive] > :first-of-type {
    opacity: 0.6;
  }
`;

export const RuleListBody = styled.div`
  display: grid;
  gap: ${({ theme }) => theme.spacing(0.75)};
  min-width: 0;
`;

export const RuleListText = styled.p`
  margin: 0;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
`;

export const RuleListMeta = styled.p`
  display: flex;
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.spacing(0.5, 2)};
  margin: 0;
  font-size: 0.75rem;
  color: ${({ theme }) => theme.vars.palette.text.secondary};
`;

export const RuleListSource = styled.p`
  margin: 0;
  padding-left: ${({ theme }) => theme.spacing(1.5)};
  border-left: 2px solid ${({ theme }) => theme.vars.palette.divider};
  font-size: 0.8125rem;
  color: ${({ theme }) => theme.vars.palette.text.secondary};
  overflow-wrap: anywhere;

  q {
    font-style: italic;
  }
`;

export const RuleListActions = styled.div`
  display: flex;
  align-items: center;
  flex-shrink: 0;
  gap: ${({ theme }) => theme.spacing(0.5)};
`;

const onErrorToast = (error: Error) => {
  enqueueSnackbar(humanizeError(error), {
    variant: 'error',
    autoHideDuration: 8000,
  });
};

const newestFirst = (rules: readonly EditorialAgentRuleFragment[]) =>
  [...rules].sort((left, right) =>
    right.createdAt.localeCompare(left.createdAt)
  );

export type EditorialAgentRuleListProps = {
  rules: readonly EditorialAgentRuleFragment[];
  loading: boolean;
  canUpdate: boolean;
};

export function EditorialAgentRuleList({
  rules,
  loading,
  canUpdate,
}: EditorialAgentRuleListProps) {
  const { t, i18n } = useTranslation();
  const deleteTitleId = useId();
  const [ruleToDelete, setRuleToDelete] =
    useState<EditorialAgentRuleFragment>();
  const [isDeleteDialogOpen, setDeleteDialogOpen] = useState(false);

  const [updateRule] = useMutation(UpdateEditorialAgentRuleDocument, {
    onError: onErrorToast,
  });
  const [deleteRule, { loading: isDeleting }] = useMutation(
    DeleteEditorialAgentRuleDocument,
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

  const dates = new Intl.DateTimeFormat(i18n.language || undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
  const when = (date: string) => dates.format(new Date(date));
  const who = (user: RuleAuthor, apiToken: RuleApiToken) =>
    user ? [user.firstName, user.name].filter(Boolean).join(' ')
    : apiToken ? t('editorialAgent.rule.viaApiKey', { key: apiToken.name })
    : t('editorialAgent.rule.unknownAuthor');

  const toggle = (rule: EditorialAgentRuleFragment) =>
    updateRule({
      variables: { id: rule.id, text: rule.text, active: !rule.active },
      optimisticResponse: {
        __typename: 'Mutation',
        updateEditorialAgentRule: { ...rule, active: !rule.active },
      },
    });

  return (
    <RuleListWrapper>
      <Typography
        variant="body2"
        sx={{ color: 'text.secondary', maxWidth: '80ch', marginBottom: 3 }}
      >
        {t('editorialAgent.rule.intro')}
      </Typography>

      {!loading && !rules.length && (
        <Typography variant="body2">
          {t('editorialAgent.rule.empty')}
        </Typography>
      )}

      <RuleListItems aria-label={t('editorialAgent.rule.title')}>
        {newestFirst(rules).map(rule => (
          <RuleListItem
            key={rule.id}
            data-inactive={rule.active ? undefined : ''}
          >
            <RuleListBody>
              <RuleListText>{rule.text}</RuleListText>

              <RuleListMeta>
                <span>
                  {t('editorialAgent.rule.added', {
                    date: when(rule.createdAt),
                    who: who(rule.createdBy, rule.createdByApiToken),
                  })}
                </span>

                {(rule.modifiedBy || rule.modifiedByApiToken) && (
                  <span>
                    {t('editorialAgent.rule.modified', {
                      date: when(rule.modifiedAt),
                      who: who(rule.modifiedBy, rule.modifiedByApiToken),
                    })}
                  </span>
                )}
              </RuleListMeta>

              {rule.sourceMessage && (
                <RuleListSource>
                  <span>
                    {t('editorialAgent.rule.source', {
                      subAgent: rule.sourceSubAgentName ?? '',
                    })}
                  </span>{' '}
                  {rule.sourceQuote && (
                    <>
                      <q>{rule.sourceQuote}</q>{' '}
                    </>
                  )}
                  <span>{rule.sourceMessage}</span>
                </RuleListSource>
              )}
            </RuleListBody>

            <RuleListActions>
              <Switch
                checked={rule.active}
                disabled={!canUpdate}
                onChange={() => toggle(rule)}
                slotProps={{
                  input: {
                    'aria-label': `${t('editorialAgent.rule.active')}: ${rule.text}`,
                  },
                }}
              />

              {canUpdate && (
                <>
                  <IconButtonTooltip caption={t('edit')}>
                    <IconButton
                      component={RouterLink}
                      to={`/editorial-agent/rules/edit/${rule.id}`}
                      aria-label={`${t('edit')}: ${rule.text}`}
                      size="small"
                    >
                      <MdEdit />
                    </IconButton>
                  </IconButtonTooltip>

                  <IconButtonTooltip caption={t('delete')}>
                    <IconButton
                      aria-label={`${t('delete')}: ${rule.text}`}
                      size="small"
                      color="error"
                      onClick={() => {
                        setRuleToDelete(rule);
                        setDeleteDialogOpen(true);
                      }}
                    >
                      <MdDelete />
                    </IconButton>
                  </IconButtonTooltip>
                </>
              )}
            </RuleListActions>
          </RuleListItem>
        ))}
      </RuleListItems>

      <Dialog
        open={isDeleteDialogOpen}
        onClose={() => setDeleteDialogOpen(false)}
        aria-labelledby={deleteTitleId}
        fullWidth
        maxWidth="xs"
      >
        <DialogTitle id={deleteTitleId}>
          {t('editorialAgent.rule.deleteTitle')}
        </DialogTitle>

        <DialogContent>
          <RuleListText>{ruleToDelete?.text}</RuleListText>

          <Typography
            variant="body2"
            sx={{ color: 'text.secondary', marginTop: 2 }}
          >
            {t('editorialAgent.rule.deleteBody')}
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
              if (!ruleToDelete) {
                return;
              }

              await deleteRule({ variables: { id: ruleToDelete.id } });
              setDeleteDialogOpen(false);
            }}
          >
            {t('delete')}
          </Button>
        </DialogActions>
      </Dialog>
    </RuleListWrapper>
  );
}
