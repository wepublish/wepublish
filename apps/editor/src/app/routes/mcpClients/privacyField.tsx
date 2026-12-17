import {
  FormControl,
  FormControlLabel,
  FormHelperText,
  Switch,
} from '@mui/material';
import { useField } from '@wepublish/form/editor';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { PrivacyModeDialog } from './privacyMode';

export function PrivacyField() {
  const { t } = useTranslation();
  const { ref, ...field } = useField<boolean>();
  const [asking, setAsking] = useState(false);
  const enforced = field.value !== false;

  return (
    <FormControl disabled={field.disabled}>
      <FormControlLabel
        label={field.label}
        control={
          <Switch
            id={field.id}
            name={field.name}
            checked={enforced}
            disabled={field.disabled || field.readOnly}
            onChange={(_event, checked) =>
              checked ? field.onChange(true) : setAsking(true)
            }
            onBlur={field.onBlur}
            slotProps={{
              input: { ref, 'aria-describedby': `${field.id}-help` },
            }}
          />
        }
      />

      <FormHelperText
        id={`${field.id}-help`}
        sx={{ mx: 0 }}
      >
        {enforced ? field.helperText : t('mcpClients.privacy.helpOff')}
      </FormHelperText>

      <PrivacyModeDialog
        open={asking}
        texts="mcpClients.privacy"
        onKeep={() => setAsking(false)}
        onSwitchOff={() => {
          setAsking(false);
          field.onChange(false);
        }}
      />
    </FormControl>
  );
}
