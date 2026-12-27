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
  EditorialHouseRuleEstimateDocument,
  EditorialHouseRulesDocument,
  StartEditorialHouseRuleRunDocument,
} from '@wepublish/editor/api';
import { enqueueSnackbar, humanizeError } from '@wepublish/ui/editor';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';

export type HouseRulesStartDialogProps = {
  open: boolean;
  onClose: () => void;
  providerName: string;
};

export function HouseRulesStartDialog({
  open,
  onClose,
  providerName,
}: HouseRulesStartDialogProps) {
  const { t, i18n } = useTranslation();
  const titleId = useId();

  const { data, error } = useQuery(EditorialHouseRuleEstimateDocument, {
    fetchPolicy: 'cache-and-network',
    skip: !open,
  });
  const [start, { loading: isStarting }] = useMutation(
    StartEditorialHouseRuleRunDocument,
    {
      refetchQueries: [EditorialHouseRulesDocument],
      awaitRefetchQueries: true,
      onCompleted: onClose,
      onError: startError => {
        enqueueSnackbar(humanizeError(startError), {
          variant: 'error',
          autoHideDuration: 8000,
        });
      },
    }
  );

  const estimate = data?.editorialHouseRuleEstimate;
  const numbers = new Intl.NumberFormat(i18n.language || undefined, {
    maximumSignificantDigits: 2,
    notation: 'compact',
    compactDisplay: 'long',
  });
  const count = (value: number) =>
    new Intl.NumberFormat(i18n.language || undefined).format(value);
  const isSelection =
    !!estimate && estimate.articleCount < estimate.publishedCount;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      aria-labelledby={titleId}
      fullWidth
      maxWidth="sm"
    >
      <DialogTitle id={titleId}>
        {t('editorialAgent.houseRules.dialogTitle')}
      </DialogTitle>

      <DialogContent>
        <Typography
          variant="body2"
          sx={{ marginBottom: 3 }}
        >
          {t('editorialAgent.houseRules.dialogBody', {
            provider: providerName,
          })}
        </Typography>

        {estimate && (
          <Typography variant="body2">
            <strong>
              {!estimate.articleCount ?
                t('editorialAgent.houseRules.readsNothing')
              : isSelection ?
                t('editorialAgent.houseRules.readsSelection', {
                  articles: count(estimate.articleCount),
                  total: count(estimate.publishedCount),
                  date:
                    estimate.since ?
                      new Intl.DateTimeFormat(i18n.language || undefined, {
                        dateStyle: 'long',
                      }).format(new Date(estimate.since))
                    : '',
                })
              : t('editorialAgent.houseRules.readsAll', {
                  articles: count(estimate.articleCount),
                })
              }
            </strong>{' '}
            {isSelection && t('editorialAgent.houseRules.readsSelectionInfo')}
          </Typography>
        )}

        {error && (
          <Alert
            severity="error"
            sx={{ marginTop: 2 }}
          >
            {humanizeError(error)}
          </Alert>
        )}

        {!!estimate?.articleCount && (
          <Alert
            severity="info"
            sx={{ marginTop: 2 }}
          >
            <strong>
              {t('editorialAgent.houseRules.estimate', {
                requests: count(estimate.requestCount),
                tokens: numbers.format(estimate.inputTokens),
              })}
            </strong>{' '}
            {t('editorialAgent.houseRules.estimateInfo')}
          </Alert>
        )}
      </DialogContent>

      <DialogActions>
        <Button
          variant="text"
          onClick={onClose}
        >
          {t('cancel')}
        </Button>

        <Button
          variant="contained"
          disabled={isStarting || !estimate?.articleCount}
          onClick={() => start()}
        >
          {t('editorialAgent.houseRules.start')}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
