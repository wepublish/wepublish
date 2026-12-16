import { useMutation, useQuery } from '@apollo/client/react';
import styled from '@emotion/styled';
import { Alert, Button, CircularProgress, Stack } from '@mui/material';
import {
  ApproveMcpAuthorizationDocument,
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

  ul {
    margin: 0;
    padding-left: ${({ theme }) => theme.spacing(2)};
    font-weight: 400;
  }
`;

const SCOPE_LABELS: Record<string, string> = {
  'mcp:read': 'mcpConsent.scopes.read',
  'mcp:write': 'mcpConsent.scopes.write',
};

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

  const allow = async () => {
    setRefusal(null);

    try {
      const { data } = await approve({ variables: { id: interactionId } });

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

              <dt>{t('mcpConsent.rights')}</dt>
              <dd>
                <ul>
                  {request.scopes.map(scope => (
                    <li key={scope}>{t(SCOPE_LABELS[scope] ?? scope)}</li>
                  ))}
                </ul>
              </dd>
            </ConsentFacts>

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
                disabled={approving}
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
