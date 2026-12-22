import styled from '@emotion/styled';
import { Checkbox, FormHelperText } from '@mui/material';
import { McpAccess } from '@wepublish/editor/api';
import { useField } from '@wepublish/form/editor';
import { useWatch } from 'react-hook-form';

import type { McpClientFormValues } from './mcpClient.schema';
import { RiskAcceptance, Risks } from './risks';

const RISKS_OF_ACCESS: Record<McpAccess, readonly string[]> = {
  read: [],
  write: ['mcpClients.risks.write'],
  dangerous: ['mcpClients.risks.write', 'mcpClients.risks.dangerous'],
};

const risksOf = (access: McpAccess, enforcePrivacyMode: boolean) => [
  'mcpClients.risks.secret',
  enforcePrivacyMode ? 'mcpClients.risks.dataPrivate' : 'mcpClients.risks.data',
  'mcpClients.risks.mistakes',
  'mcpClients.risks.injection',
  ...RISKS_OF_ACCESS[access],
];

const Field = styled.div`
  display: grid;
  gap: ${({ theme }) => theme.spacing(2)};
`;

export function RiskField() {
  const { ref, ...field } = useField<boolean>();
  const access =
    useWatch<McpClientFormValues, 'maxAccess'>({ name: 'maxAccess' }) ??
    McpAccess.Read;
  const enforcePrivacyMode =
    useWatch<McpClientFormValues, 'enforcePrivacyMode'>({
      name: 'enforcePrivacyMode',
    }) !== false;

  return (
    <Field>
      <Risks
        id={`${field.id}-risks`}
        access={access}
        title="mcpClients.risks.title"
        risks={risksOf(access, enforcePrivacyMode)}
      />

      <div>
        <RiskAcceptance
          label={field.label}
          control={
            <Checkbox
              id={field.id}
              name={field.name}
              checked={field.value === true}
              disabled={field.disabled || field.readOnly}
              onChange={(_event, checked) => field.onChange(checked)}
              onBlur={field.onBlur}
              slotProps={{
                input: {
                  ref,
                  required: true,
                  'aria-invalid': field.invalid || undefined,
                  'aria-describedby': `${field.id}-risks ${field.id}-error`,
                },
              }}
            />
          }
        />

        <FormHelperText
          id={`${field.id}-error`}
          error
        >
          {field.error}
        </FormHelperText>
      </div>
    </Field>
  );
}
