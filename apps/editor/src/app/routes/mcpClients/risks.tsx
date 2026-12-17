import styled from '@emotion/styled';
import { Alert, AlertTitle, FormControlLabel } from '@mui/material';
import { McpAccess } from '@wepublish/editor/api';
import { useTranslation } from 'react-i18next';

const SEVERITY = {
  read: 'info',
  write: 'warning',
  dangerous: 'error',
} as const satisfies Record<McpAccess, string>;

const RiskList = styled.ul`
  margin: 0;
  padding-left: ${({ theme }) => theme.spacing(2)};

  li + li {
    margin-top: ${({ theme }) => theme.spacing(0.5)};
  }
`;

export const RiskAcceptance = styled(FormControlLabel)`
  align-items: flex-start;

  .MuiCheckbox-root {
    padding-top: 0;
  }
`;

export type RisksProps = {
  readonly id: string;
  readonly access: McpAccess;
  readonly title: string;
  readonly risks: readonly string[];
};

export function Risks({ id, access, title, risks }: RisksProps) {
  const { t } = useTranslation();

  return (
    <Alert
      id={id}
      role="group"
      severity={SEVERITY[access]}
      variant="outlined"
      sx={{ color: 'text.primary' }}
    >
      <AlertTitle>{t(title)}</AlertTitle>
      <RiskList>
        {risks.map(risk => (
          <li key={risk}>{t(risk)}</li>
        ))}
      </RiskList>
    </Alert>
  );
}
