import { Alert } from '@mui/material';
import type { FormValues } from '@wepublish/form/editor';
import { useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';

import type { webhookEndpointSchema } from './webhookEndpoint.schema';

/** Shown while names and email addresses are switched on for an endpoint. */
export function PersonalDataNotice() {
  const { t } = useTranslation();
  const includePersonalData = useWatch<
    FormValues<typeof webhookEndpointSchema>,
    'includePersonalData'
  >({ name: 'includePersonalData' });

  return includePersonalData ?
      <Alert severity="warning">
        {t('webhooks.panels.personalDataNotice')}
      </Alert>
    : null;
}
