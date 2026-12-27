import styled from '@emotion/styled';
import { FormControlLabel, Radio, RadioGroup } from '@mui/material';
import { McpAccess } from '@wepublish/editor/api';
import type { Ref } from 'react';
import { useTranslation } from 'react-i18next';
import { MdWarning } from 'react-icons/md';

const ACCESS_LABELS: Record<McpAccess, string> = {
  read: 'mcpClients.access.read',
  write: 'mcpClients.access.write',
  dangerous: 'mcpClients.access.dangerous',
};

const DangerousLabel = styled.span`
  display: inline-flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing(0.5)};
  color: ${({ theme }) => theme.vars.palette.error.main};
  font-weight: 600;

  svg {
    flex-shrink: 0;
    font-size: 1.25em;
  }
`;

const AccessHelp = styled.p`
  margin: ${({ theme }) => theme.spacing(-0.5, 0, 1)};
  padding-left: 27px;
  color: ${({ theme }) => theme.vars.palette.text.secondary};
  font-size: ${({ theme }) => theme.typography.body2.fontSize};
`;

export function AccessLabel({ access }: { readonly access: McpAccess }) {
  const { t } = useTranslation();
  const label = t(ACCESS_LABELS[access]);

  if (access !== McpAccess.Dangerous) {
    return <>{label}</>;
  }

  return (
    <DangerousLabel data-testid="dangerousAccess">
      <MdWarning aria-hidden="true" />
      {label}
    </DangerousLabel>
  );
}

export type AccessLevelOption = {
  readonly access: McpAccess;
  readonly help: string;
};

export type AccessLevelsProps = {
  readonly id: string;
  readonly levels: readonly AccessLevelOption[];
  readonly value: McpAccess | null | undefined;
  readonly labelledBy: string;
  readonly describedBy?: string;
  readonly name?: string;
  readonly disabled?: boolean;
  readonly inputRef?: Ref<HTMLInputElement>;
  readonly onChange: (access: McpAccess) => void;
  readonly onBlur?: () => void;
};

export function AccessLevels({
  id,
  levels,
  value,
  labelledBy,
  describedBy,
  name,
  disabled,
  inputRef,
  onChange,
  onBlur,
}: AccessLevelsProps) {
  const { t } = useTranslation();

  return (
    <RadioGroup
      name={name}
      value={value ?? ''}
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      onChange={(_event, next) => onChange(next as McpAccess)}
      onBlur={onBlur}
    >
      {levels.map(({ access, help }) => (
        <div key={access}>
          <FormControlLabel
            value={access}
            label={<AccessLabel access={access} />}
            disabled={disabled}
            control={
              <Radio
                size="small"
                color={access === McpAccess.Dangerous ? 'error' : 'primary'}
                slotProps={{
                  input: {
                    'aria-describedby': `${id}-${access}`,
                    ...(access === value ? { ref: inputRef } : {}),
                  },
                }}
              />
            }
          />
          <AccessHelp id={`${id}-${access}`}>{t(help)}</AccessHelp>
        </div>
      ))}
    </RadioGroup>
  );
}
