import { Alert, Snackbar } from '@mui/material';
import { ComponentType, createElement, memo, useEffect, useState } from 'react';

import { translateApolloErrorMessage } from './api-alert';

type Toast = { severity: 'error' | 'info'; message: string };

export const withErrorSnackbar = <P extends object>(
  ControlledComponent: ComponentType<P>
) =>
  memo<P>(props => {
    const [toast, setToast] = useState<Toast>();
    const [open, setOpen] = useState<boolean>(false);

    useEffect(() => {
      const url = new URL(window.location.href);
      const rawError = url.searchParams.get('error');
      const info = url.searchParams.get('info');
      const errorMsg = rawError ? translateApolloErrorMessage(rawError) : null;
      const next: Toast | undefined =
        errorMsg ? { severity: 'error', message: errorMsg }
        : info ? { severity: 'info', message: info }
        : undefined;

      if (next && toast?.message !== next.message) {
        setToast(next);
        setOpen(true);
      }
    }, [toast]);

    return (
      <>
        {createElement(ControlledComponent, props as P)}

        <Snackbar
          anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
          open={open}
        >
          <Alert
            severity={toast?.severity}
            variant="filled"
            onClose={() => setOpen(false)}
          >
            {toast?.message}
          </Alert>
        </Snackbar>
      </>
    );
  });
