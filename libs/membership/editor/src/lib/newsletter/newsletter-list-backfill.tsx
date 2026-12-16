import styled from '@emotion/styled';
import { useMutation } from '@apollo/client/react';
import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  FormHelperText,
} from '@mui/material';
import { BackfillNewsletterListDocument } from '@wepublish/editor/api';
import {
  type SectionComponentProps,
  useFormStatus,
} from '@wepublish/form/editor';
import { enqueueSnackbar, humanizeError } from '@wepublish/ui/editor';
import { createContext, useContext, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MdGroupAdd } from 'react-icons/md';

export const NewsletterListIdContext = createContext<string | null>(null);

export const NewsletterListBackfillAction = styled.div`
  display: grid;
  justify-items: start;
  gap: ${({ theme }) => theme.spacing(1)};
`;

const showError = (error: unknown) => {
  enqueueSnackbar(humanizeError(error), {
    variant: 'error',
    autoHideDuration: 8000,
  });
};

export function NewsletterListBackfill(_props: SectionComponentProps) {
  const { t } = useTranslation();
  const listId = useContext(NewsletterListIdContext);
  const { isDirty } = useFormStatus();
  const hintId = useId();
  const [confirming, setConfirming] = useState(false);
  const [backfill, { loading }] = useMutation(BackfillNewsletterListDocument, {
    refetchQueries: ['NewsletterSubscribers', 'NewsletterSubscriberCounts'],
  });

  const confirm = async () => {
    setConfirming(false);

    if (listId === null) {
      return;
    }

    const result = await backfill({ variables: { id: listId } }).catch(
      showError
    );

    if (!result) {
      return;
    }

    enqueueSnackbar(
      t('newsletter.backfill.success', {
        count: result.data?.backfillNewsletterList ?? 0,
      }),
      { variant: 'success', autoHideDuration: 3000 }
    );
  };

  return (
    <NewsletterListBackfillAction>
      <Button
        variant="outlined"
        startIcon={<MdGroupAdd />}
        disabled={isDirty || loading}
        aria-describedby={isDirty ? hintId : undefined}
        onClick={() => setConfirming(true)}
      >
        {t('newsletter.backfill.button')}
      </Button>
      {isDirty ?
        <FormHelperText id={hintId}>
          {t('newsletter.backfill.saveFirst')}
        </FormHelperText>
      : null}

      <Dialog
        open={confirming}
        maxWidth="xs"
        fullWidth
        onClose={() => setConfirming(false)}
      >
        <DialogTitle>{t('newsletter.backfill.confirmTitle')}</DialogTitle>
        <DialogContent>
          <DialogContentText>
            {t('newsletter.backfill.confirmBody')}
          </DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button
            variant="text"
            onClick={() => setConfirming(false)}
          >
            {t('cancel')}
          </Button>
          <Button
            variant="contained"
            onClick={confirm}
          >
            {t('newsletter.backfill.confirm')}
          </Button>
        </DialogActions>
      </Dialog>
    </NewsletterListBackfillAction>
  );
}
