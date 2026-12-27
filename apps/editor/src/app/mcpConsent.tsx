import { CombinedGraphQLErrors } from '@apollo/client';
import { useMutation, useQuery } from '@apollo/client/react';
import styled from '@emotion/styled';
import {
  Alert,
  Button,
  Checkbox,
  CircularProgress,
  FormControlLabel,
  Link,
  Stack,
  Switch,
  Typography,
} from '@mui/material';
import {
  ApproveMcpAuthorizationDocument,
  LocalStorageKey,
  McpAccess,
  McpAuthorizationRequestDocument,
} from '@wepublish/editor/api';
import {
  MCP_CLIENT_PAUSED,
  MCP_SIGN_IN_AGAIN,
  MCP_TWO_FACTOR_MISSING,
} from '@wepublish/permissions';
import {
  AuthContext,
  humanizeError,
  LoginTemplate,
} from '@wepublish/ui/editor';
import { useContext, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Link as RouterLink,
  Navigate,
  useLocation,
  useNavigate,
  useParams,
} from 'react-router-dom';

import { loginRedirectUrl } from './loginRedirect';
import { AccessLabel, AccessLevels } from './routes/mcpClients/accessLevels';
import { ACCESS_SCOPES } from './routes/mcpClients/accessScopes';
import { PrivacyModeDialog } from './routes/mcpClients/privacyMode';
import { RiskAcceptance, Risks } from './routes/mcpClients/risks';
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
    overflow-wrap: anywhere;
  }

  @media (max-width: 480px) {
    grid-template-columns: minmax(0, 1fr);
    row-gap: 0;

    dd + dt {
      margin-top: ${({ theme }) => theme.spacing(1)};
    }
  }
`;

const FocusTarget = styled.span`
  outline: none;
`;

const LEVELS = [
  { access: McpAccess.Read, help: 'mcpConsent.access.read', risks: [] },
  {
    access: McpAccess.Write,
    help: 'mcpConsent.access.write',
    risks: ['mcpConsent.risks.write'],
  },
  {
    access: McpAccess.Dangerous,
    help: 'mcpConsent.access.dangerous',
    risks: ['mcpConsent.risks.write', 'mcpConsent.risks.dangerous'],
  },
];

const sessionEnded = (error: unknown) =>
  CombinedGraphQLErrors.is(error) &&
  error.errors.some(
    ({ extensions }) => extensions?.['code'] === 'UNAUTHENTICATED'
  );

const answeredWith = (error: unknown, reason: string) =>
  CombinedGraphQLErrors.is(error) &&
  error.errors.some(({ message }) => message === reason);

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
  const navigate = useNavigate();
  const { interactionId = '' } = useParams();
  const { session } = useContext(AuthContext);
  const [refusal, setRefusal] = useState<{
    text: string;
    severity: 'error' | 'warning';
  } | null>(null);
  const [access, setAccess] = useState(McpAccess.Read);
  const [wantsPrivacy, setWantsPrivacy] = useState(true);
  const [askingPrivacy, setAskingPrivacy] = useState(false);
  const [acceptedBy, setAcceptedBy] = useState<string | null>(null);
  const [answering, setAnswering] = useState<'allow' | 'deny' | null>(null);
  const titleRef = useRef<HTMLSpanElement>(null);
  const refusalRef = useRef<HTMLDivElement>(null);
  const problemRef = useRef<HTMLDivElement>(null);
  const { data, error, refetch } = useQuery(McpAuthorizationRequestDocument, {
    variables: { id: interactionId },
    skip: !session,
  });
  const [approve] = useMutation(ApproveMcpAuthorizationDocument);

  const email = session?.email ?? null;
  const accepted = email !== null && acceptedBy === email;
  const setAccepted = (checked: boolean) =>
    setAcceptedBy(checked ? email : null);

  const request = data?.mcpAuthorizationRequest;
  const ready = !!request;
  const expired = !!data && !request;

  useEffect(() => {
    if (expired) {
      problemRef.current?.focus();
    }
  }, [expired]);

  useEffect(() => {
    const comeBack = ({ persisted }: PageTransitionEvent) => {
      if (persisted) {
        setAnswering(null);
      }
    };

    window.addEventListener('pageshow', comeBack);

    return () => window.removeEventListener('pageshow', comeBack);
  }, []);

  useEffect(() => {
    if (ready) {
      titleRef.current?.focus();
    }
  }, [ready]);

  useEffect(() => {
    if (refusal) {
      refusalRef.current?.focus();
    }
  }, [refusal]);

  if (session === null) {
    return (
      <Navigate
        to={loginRedirectUrl(location)}
        replace
      />
    );
  }

  const levels = LEVELS.filter(
    ({ access }) =>
      access === McpAccess.Read ||
      ACCESS_SCOPES[access].every(scope => request?.scopes.includes(scope))
  );
  const chosen = levels.find(level => level.access === access) ?? levels[0];
  const privacyMode = request?.enforcePrivacyMode !== false || wantsPrivacy;

  const choosePrivacy = (next: boolean) => {
    setAskingPrivacy(false);
    setWantsPrivacy(next);
    setAccepted(false);
  };

  const signInAgain = `/logout?next=${encodeURIComponent(location.pathname)}`;

  if (answeredWith(error, MCP_SIGN_IN_AGAIN)) {
    return (
      <Navigate
        to={signInAgain}
        replace
      />
    );
  }

  const isGone = async () => {
    const { data } = await refetch();

    return data?.mcpAuthorizationRequest === null;
  };

  const retry = async () => {
    await refetch().catch(() => undefined);
    problemRef.current?.focus();
  };

  const deny = async (url: string) => {
    setAnswering('deny');

    if (await isGone().catch(() => false)) {
      setAnswering(null);
    } else {
      leave(url);
    }
  };

  const allow = async () => {
    setAnswering('allow');
    setRefusal(null);

    if (
      localStorage.getItem(LocalStorageKey.SessionToken) !==
      session?.sessionToken
    ) {
      leave(location.pathname);
      return;
    }

    try {
      const { data } = await approve({
        variables: {
          id: interactionId,
          scopes: [...ACCESS_SCOPES[chosen.access]],
          privacyMode,
        },
      });

      if (data) {
        leave(data.approveMcpAuthorization.redirectUrl);
      } else {
        setAnswering(null);
      }
    } catch (failure) {
      if (sessionEnded(failure) || answeredWith(failure, MCP_SIGN_IN_AGAIN)) {
        navigate(signInAgain);
        return;
      }

      if (!(await isGone().catch(() => false))) {
        setRefusal(
          answeredWith(failure, MCP_CLIENT_PAUSED) ?
            {
              text: t('mcpConsent.paused', { client: request?.clientName }),
              severity: 'warning',
            }
          : answeredWith(failure, MCP_TWO_FACTOR_MISSING) ?
            { text: t('mcpConsent.twoFactorMissing'), severity: 'error' }
          : { text: humanizeError(failure), severity: 'error' }
        );
      }

      setAnswering(null);
    }
  };

  return (
    <LoginTemplate
      title={
        <FocusTarget
          ref={titleRef}
          tabIndex={-1}
        >
          {t('mcpConsent.title')}
        </FocusTarget>
      }
      backgroundChildren={<Background />}
    >
      <Stack spacing={3}>
        {!data && !error && (
          <CircularProgress
            aria-label={t('loading')}
            sx={{ alignSelf: 'center' }}
          />
        )}

        {!data && error && (
          <Alert
            ref={problemRef}
            tabIndex={-1}
            severity="error"
            action={
              <Button
                color="inherit"
                size="small"
                onClick={retry}
              >
                {t('mcpConsent.retry')}
              </Button>
            }
          >
            {t('mcpConsent.loadFailed')}
          </Alert>
        )}

        {expired && (
          <Alert
            ref={problemRef}
            tabIndex={-1}
            severity="warning"
          >
            {t('mcpConsent.expired')}
          </Alert>
        )}

        {session && request && (
          <>
            <p>{t('mcpConsent.intro')}</p>

            <ConsentFacts>
              <dt>{t('mcpConsent.client')}</dt>
              <dd>{request.clientName}</dd>

              <dt>{t('mcpConsent.redirectHost')}</dt>
              <dd>{request.redirectHost}</dd>

              <dt>{t('mcpConsent.editor')}</dt>
              <dd>{window.location.host}</dd>

              <dt>{t('mcpConsent.account')}</dt>
              <dd>
                {session.email}
                <br />
                <Link
                  component={RouterLink}
                  to={signInAgain}
                  variant="body2"
                >
                  {t('mcpConsent.otherAccount')}
                </Link>
              </dd>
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
                  <strong>
                    <AccessLabel access={chosen.access} />
                  </strong>
                  <Typography
                    variant="body2"
                    color="textSecondary"
                  >
                    {t(chosen.help)}
                  </Typography>
                </>
              : <AccessLevels
                  id="mcp-consent"
                  labelledBy="mcp-consent-rights"
                  levels={levels}
                  value={chosen.access}
                  disabled={!!answering}
                  onChange={next => {
                    setAccess(next);
                    setAccepted(false);
                  }}
                />
              }
            </div>

            <div>
              {request.enforcePrivacyMode ?
                <>
                  <Typography
                    variant="subtitle1"
                    component="h2"
                  >
                    {t('mcpConsent.privacy.title')}
                  </Typography>
                  <strong>{t('mcpConsent.privacy.enforced')}</strong>
                </>
              : <FormControlLabel
                  label={t('mcpConsent.privacy.title')}
                  control={
                    <Switch
                      checked={wantsPrivacy}
                      disabled={!!answering}
                      slotProps={{
                        input: { 'aria-describedby': 'mcp-consent-privacy' },
                      }}
                      onChange={(_event, checked) =>
                        checked ? choosePrivacy(true) : setAskingPrivacy(true)
                      }
                    />
                  }
                />
              }

              <Typography
                id="mcp-consent-privacy"
                variant="body2"
                color="textSecondary"
              >
                {t(
                  privacyMode ?
                    'mcpConsent.privacy.help'
                  : 'mcpConsent.privacy.helpOff'
                )}
              </Typography>

              <PrivacyModeDialog
                open={askingPrivacy}
                texts="mcpConsent.privacy"
                onKeep={() => setAskingPrivacy(false)}
                onSwitchOff={() => choosePrivacy(false)}
              />
            </div>

            <Risks
              id="mcp-consent-risks"
              access={chosen.access}
              title="mcpConsent.risks.title"
              risks={[
                privacyMode ?
                  'mcpConsent.risks.dataPrivate'
                : 'mcpConsent.risks.data',
                'mcpConsent.risks.mistakes',
                'mcpConsent.risks.injection',
                ...chosen.risks,
              ]}
            />

            <div>
              <RiskAcceptance
                label={t('mcpConsent.risks.accept')}
                control={
                  <Checkbox
                    checked={accepted}
                    disabled={!!answering}
                    slotProps={{
                      input: { 'aria-describedby': 'mcp-consent-risks' },
                    }}
                    onChange={(_, checked) => setAccepted(checked)}
                  />
                }
              />
            </div>

            <Typography variant="body2">{t('mcpConsent.ending')}</Typography>

            {refusal && (
              <Alert
                ref={refusalRef}
                tabIndex={-1}
                severity={refusal.severity}
              >
                {refusal.text}
              </Alert>
            )}

            <Typography
              id="mcp-consent-accept-first"
              role="status"
              variant="body2"
              sx={{ textAlign: 'right' }}
            >
              {accepted ? '' : t('mcpConsent.risks.acceptFirst')}
            </Typography>

            <Stack
              direction="row"
              spacing={2}
              sx={{ justifyContent: 'flex-end' }}
            >
              <Button
                variant="text"
                disabled={answering === 'allow'}
                loading={answering === 'deny'}
                onClick={() => deny(request.abortUrl)}
              >
                {t('mcpConsent.deny')}
              </Button>

              <Button
                variant="contained"
                disabled={!accepted || answering === 'deny'}
                loading={answering === 'allow'}
                aria-describedby="mcp-consent-accept-first"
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
