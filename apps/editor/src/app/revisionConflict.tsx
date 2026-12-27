import { CombinedGraphQLErrors } from '@apollo/client';
import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
} from '@mui/material';
import { useRef } from 'react';
import { useTranslation } from 'react-i18next';

export const isRevisionConflict = (error: unknown) =>
  CombinedGraphQLErrors.is(error) &&
  error.errors.some(({ extensions }) => extensions?.['status'] === 409);

export function useSavesInTurn() {
  const base = useRef<string | undefined>(undefined);
  const running = useRef<Promise<unknown> | null>(null);

  const inTurn = <T,>(
    save: (baseRevisionId: string | undefined) => Promise<T>,
    newest: (result: T) => string | undefined
  ) => {
    const start = () =>
      save(base.current).then(result => {
        base.current = newest(result) ?? base.current;

        return result;
      });
    const run = running.current ? running.current.then(start) : start();
    const settled = run.catch(() => undefined);

    running.current = settled;
    settled.then(() => {
      if (running.current === settled) {
        running.current = null;
      }
    });

    return run;
  };

  const startFrom = (revisionId: string) => {
    base.current = revisionId;
  };

  return { inTurn, startFrom };
}

export function RevisionConflictDialog({
  open,
  onClose,
  onReload,
  onOverwrite,
}: {
  open: boolean;
  onClose: () => void;
  onReload: () => void;
  onOverwrite: () => void;
}) {
  const { t } = useTranslation();

  return (
    <Dialog
      open={open}
      onClose={onClose}
    >
      <DialogTitle>{t('revisionConflict.title')}</DialogTitle>

      <DialogContent>
        <DialogContentText>{t('revisionConflict.text')}</DialogContentText>
      </DialogContent>

      <DialogActions>
        <Button onClick={onClose}>{t('revisionConflict.cancel')}</Button>
        <Button onClick={onReload}>{t('revisionConflict.reload')}</Button>
        <Button
          variant="contained"
          onClick={onOverwrite}
        >
          {t('revisionConflict.overwrite')}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
