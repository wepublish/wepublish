import styled from '@emotion/styled';
import { Alert, Chip, FormHelperText, Typography } from '@mui/material';
import { useId } from 'react';
import { useFormContext, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';

import { applicationOf, APPLICATIONS, redirectUriOf } from './applications';
import type { McpClientFormValues } from './mcpClient.schema';

const Choices = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.spacing(1)};
`;

const names = new Set(APPLICATIONS.map(({ name }) => name));

export function ApplicationPicker() {
  const { t } = useTranslation();
  const id = useId();
  const { formState, getValues, setValue } =
    useFormContext<McpClientFormValues>();
  const { isSubmitted } = formState;
  const redirectUri =
    useWatch<McpClientFormValues, 'redirectUri'>({ name: 'redirectUri' }) ?? '';
  const placeholder = `<${t('mcpClients.panels.yourAddress')}>`;
  const chosen = applicationOf(
    redirectUri.replace(placeholder, 'host.invalid')
  );

  return (
    <div>
      <Typography
        id={`${id}-label`}
        variant="body2"
        sx={{ mb: 1 }}
      >
        {t('mcpClients.panels.application')}
      </Typography>

      <Typography
        variant="body2"
        color="textSecondary"
        sx={{ mb: 1 }}
      >
        {t('mcpClients.panels.weAssist')}
      </Typography>

      <Choices
        role="group"
        aria-labelledby={`${id}-label`}
        aria-describedby={`${id}-help`}
      >
        {APPLICATIONS.map(application => (
          <Chip
            key={application.name}
            component="button"
            type="button"
            clickable
            label={application.name}
            color={application === chosen ? 'primary' : 'default'}
            variant={application === chosen ? 'filled' : 'outlined'}
            aria-pressed={application === chosen}
            onClick={() => {
              const options = {
                shouldDirty: true,
                shouldValidate: isSubmitted,
              };

              setValue(
                'redirectUri',
                redirectUriOf(application, placeholder),
                options
              );
              setValue('acceptsRisks', false);

              if (names.has(getValues('name') || application.name)) {
                setValue('name', application.name, options);
              }
            }}
          />
        ))}
      </Choices>

      <FormHelperText id={`${id}-help`}>
        {t(
          chosen?.selfHosted ?
            'mcpClients.panels.applicationOwnHost'
          : 'mcpClients.panels.applicationHelp'
        )}
      </FormHelperText>

      <div role="status">
        {chosen?.usProvider && (
          <Alert
            severity="warning"
            variant="outlined"
            role="presentation"
            sx={{ mt: 2, color: 'text.primary' }}
          >
            {t('mcpClients.panels.notEuropean', {
              name: chosen.name,
              provider: chosen.usProvider,
            })}
          </Alert>
        )}
      </div>
    </div>
  );
}
