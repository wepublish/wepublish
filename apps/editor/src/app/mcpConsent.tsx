import { useMutation, useQuery } from '@apollo/client/react';
import styled from '@emotion/styled';
import {
  Alert,
  AlertTitle,
  Button,
  Checkbox,
  CircularProgress,
  FormControlLabel,
  Radio,
  RadioGroup,
  Stack,
  Typography,
} from '@mui/material';
import {
  ApproveMcpAuthorizationDocument,
  McpAccess,
  McpAuthorizationRequestDocument,
} from '@wepublish/editor/api';
import {
  AuthContext,
  humanizeError,
  LoginTemplate,
} from '@wepublish/ui/editor';
import { useContext, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Navigate, useLocation, useParams } from 'react-router-dom';

import { loginRedirectUrl } from './loginRedirect';
import { Background } from './ui/loginBackground';

export const ConsentFacts = styled.dl`
  display: grid;
  grid-template-columns: max-content 1fr;
  gap: ${({ theme }) => theme.spacing(1, 2)};
  margin: 0;

  dt {
    color: ${({ theme }) => theme.vars.palette.text.secondary};
  }

  dd {
    margin: 0;
    font-weight: 600;
    word-break: break-word;
  }
`;

const AccessHelp = styled.p`
  margin: 0 0 ${({ theme }) => theme.spacing(1)};
  padding-left: ${({ theme }) => theme.spacing(4)};
  color: ${({ theme }) => theme.vars.palette.text.secondary};
  font-size: ${({ theme }) => theme.typography.body2.fontSize};
`;

const RiskList = styled.ul`
  margin: 0;
  padding-left: ${({ theme }) => theme.spacing(2)};

  li + li {
    margin-top: ${({ theme }) => theme.spacing(0.5)};
  }
`;

const LEVELS = [
  {
    access: McpAccess.Read,
    label: 'mcpClients.access.read',
    help: 'mcpConsent.access.read',
    scopes: ['mcp:read'],
    risks: ['mcpConsent.risks.data', 'mcpConsent.risks.mistakes'],
  },
  {
    access: McpAccess.Write,
    label: 'mcpClients.access.write',
    help: 'mcpConsent.access.write',
    scopes: ['mcp:read', 'mcp:write'],
    risks: [
      'mcpConsent.risks.data',
      'mcpConsent.risks.mistakes',
      'mcpConsent.risks.write',
    ],
  },
  {
    access: McpAccess.Dangerous,
    label: 'mcpClients.access.dangerous',
    help: 'mcpConsent.access.dangerous',
    scopes: ['mcp:read', 'mcp:write', 'mcp:dangerous'],
    risks: [
      'mcpConsent.risks.data',
      'mcpConsent.risks.mistakes',
      'mcpConsent.risks.write',
      'mcpConsent.risks.dangerous',
    ],
  },
];

export type McpConsentProps = {
  /** Leaves the editor for the OAuth server; replaced in tests. */
  readonly leave?: (url: string) => void;
};

/**
 * The editor half of the MCP OAuth login: the API sends the browser here with
 * an interaction id, the signed-in user agrees, and the API gets a one-time
 * handoff code back through the redirect.
 */
export function McpConsent({
  leave = url => window.location.assign(url),
}: McpConsentProps) {
  const { t } = useTranslation();
  const location = useLocation();
  const { interactionId = '' } = useParams();
  const { session } = useContext(AuthContext);
  const [refusal, setRefusal] = useState<string | null>(null);
  const [access, setAccess] = useState(McpAccess.Read);
  const [accepted, setAccepted] = useState(false);
  const { data, loading, error } = useQuery(McpAuthorizationRequestDocument, {
    variables: { id: interactionId },
    skip: !session,
  });
  const [approve, { loading: approving }] = useMutation(
    ApproveMcpAuthorizationDocument
  );

  if (!session) {
    return (
      <Navigate
        to={loginRedirectUrl(location)}
        replace
      />
    );
  }

  const request = data?.mcpAuthorizationRequest;
  const levels = LEVELS.filter(
    ({ access, scopes }) =>
      access === McpAccess.Read ||
      scopes.every(scope => request?.scopes.includes(scope))
  );
  const chosen = levels.find(level => level.access === access) ?? levels[0];

  const allow = async () => {
    setRefusal(null);

    try {
      const { data } = await approve({
        variables: { id: interactionId, scopes: chosen.scopes },
      });

      if (data) {
        leave(data.approveMcpAuthorization.redirectUrl);
      }
    } catch (failure) {
      setRefusal(humanizeError(failure));
    }
  };

  return (
    <LoginTemplate
      title={t('mcpConsent.title')}
      backgroundChildren={<Background />}
    >
      <Stack spacing={3}>
        {loading && <CircularProgress sx={{ alignSelf: 'center' }} />}

        {error && <Alert severity="error">{humanizeError(error)}</Alert>}

        {!loading && !error && !request && (
          <Alert severity="warning">{t('mcpConsent.expired')}</Alert>
        )}

        {request && (
          <>
            <p>{t('mcpConsent.intro')}</p>

            <ConsentFacts>
              <dt>{t('mcpConsent.client')}</dt>
              <dd>{request.clientName}</dd>

              <dt>{t('mcpConsent.instance')}</dt>
              <dd>{request.instance}</dd>

              <dt>{t('mcpConsent.account')}</dt>
              <dd>{session.email}</dd>
            </ConsentFacts>

            <div>
              <Typography
                id="mcp-consent-rights"
                variant="subtitle1"
                component="h2"
              >
                {t('mcpConsent.rights')}
              </Typography>

              {levels.length === 1 ?
                <>
                  <strong>{t(chosen.label)}</strong>
                  <AccessHelp>{t(chosen.help)}</AccessHelp>
                </>
              : <RadioGroup
                  aria-labelledby="mcp-consent-rights"
                  value={chosen.access}
                  onChange={(_, value) => {
                    setAccess(value as McpAccess);
                    setAccepted(false);
                  }}
                >
                  {levels.map(({ access, label, help }) => (
                    <div key={access}>
                      <FormControlLabel
                        value={access}
                        label={t(label)}
                        control={
                          <Radio
                            size="small"
                            slotProps={{
                              input: {
                                'aria-describedby': `mcp-consent-${access}`,
                              },
                            }}
                          />
                        }
                      />
                      <AccessHelp id={`mcp-consent-${access}`}>
                        {t(help)}
                      </AccessHelp>
                    </div>
                  ))}
                </RadioGroup>
              }
            </div>

            <Alert
              severity={
                chosen.access === McpAccess.Dangerous ? 'error' : 'warning'
              }
            >
              <AlertTitle>{t('mcpConsent.risks.title')}</AlertTitle>
              <RiskList>
                {chosen.risks.map(risk => (
                  <li key={risk}>{t(risk)}</li>
                ))}
              </RiskList>
            </Alert>

            <FormControlLabel
              label={t('mcpConsent.risks.accept')}
              control={
                <Checkbox
                  checked={accepted}
                  onChange={(_, checked) => setAccepted(checked)}
                />
              }
            />

            {refusal && <Alert severity="error">{refusal}</Alert>}

            <Stack
              direction="row"
              spacing={2}
              sx={{ justifyContent: 'flex-end' }}
            >
              <Button
                variant="text"
                onClick={() => leave(request.abortUrl)}
              >
                {t('mcpConsent.deny')}
              </Button>

              <Button
                variant="contained"
                disabled={approving || !accepted}
                onClick={allow}
              >
                {t('mcpConsent.allow')}
              </Button>
            </Stack>
          </>
        )}
      </Stack>
    </LoginTemplate>
  );
}
