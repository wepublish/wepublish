import { useQuery } from '@apollo/client/react';
import { Alert, FormControl, FormHelperText, FormLabel } from '@mui/material';
import { McpAccess, McpClientsDocument } from '@wepublish/editor/api';
import { useField } from '@wepublish/form/editor';
import { useTranslation } from 'react-i18next';

import { AccessLevels } from './accessLevels';

const levels = [
  { access: McpAccess.Read, help: 'mcpClients.accessHelp.read' },
  { access: McpAccess.Write, help: 'mcpClients.accessHelp.write' },
  { access: McpAccess.Dangerous, help: 'mcpClients.accessHelp.dangerous' },
];

export function AccessField() {
  const { t } = useTranslation();
  const { ref, ...field } = useField<McpAccess | null>();
  const { data } = useQuery(McpClientsDocument, {
    fetchPolicy: 'cache-only',
  });
  const readOnly = data?.mcpServerInfo.writeEnabled === false;

  return (
    <FormControl
      error={field.invalid}
      disabled={field.disabled}
    >
      <FormLabel id={`${field.id}-label`}>{field.label}</FormLabel>
      <FormHelperText
        id={`${field.id}-help`}
        sx={{ mx: 0, mb: 0.5 }}
      >
        {field.error ?? field.helperText}
      </FormHelperText>
      <AccessLevels
        id={field.id}
        name={field.name}
        levels={levels}
        value={field.value}
        labelledBy={`${field.id}-label`}
        describedBy={`${field.id}-help`}
        disabled={field.disabled || field.readOnly}
        inputRef={ref}
        onChange={field.onChange}
        onBlur={field.onBlur}
      />
      {readOnly && (
        <Alert severity="info">{t('mcpClients.overview.readOnly')}</Alert>
      )}
    </FormControl>
  );
}
