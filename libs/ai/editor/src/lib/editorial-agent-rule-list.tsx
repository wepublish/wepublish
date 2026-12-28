import { useMutation } from '@apollo/client/react';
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

import { RuleEvidence } from './house-rule-proposals';
import {
  RuleListActions,
  RuleListBody,
  RuleListItem,
  RuleListItems,
  RuleListMeta,
  RuleListSource,
  RuleListText,
} from './rule-list-parts';

type RuleAuthor = EditorialAgentRuleFragment['createdBy'];
type RuleApiToken = EditorialAgentRuleFragment['createdByApiToken'];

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
        setDeleteDialogOpen(false);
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

  // Only the switch: the text on screen may be older than what is stored.
  const toggle = (rule: EditorialAgentRuleFragment) =>
    updateRule({
      variables: { id: rule.id, active: !rule.active },
      optimisticResponse: {
        __typename: 'Mutation',
        updateEditorialAgentRule: { ...rule, active: !rule.active },
      },
    });

  return (
    <>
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

              <RuleEvidence rule={rule} />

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
                      to={`/editorial-assistant/rules/edit/${rule.id}`}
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
            onClick={() => {
              if (ruleToDelete) {
                void deleteRule({ variables: { id: ruleToDelete.id } });
              }
            }}
          >
            {t('delete')}
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
