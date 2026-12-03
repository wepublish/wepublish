import { useMutation, useQuery } from '@apollo/client/react';
import { Alert, Button, Stack, Typography } from '@mui/material';
import {
  type FullUserFragment,
  LoginCodeSecondFactor,
  ReissueUserLoginCodeDocument,
  RevokeUserLoginCodeDocument,
  SettingsListDocument,
  UserLoginCodeDocument,
} from '@wepublish/editor/api';
import { useAuthorisation } from '@wepublish/ui/editor';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { isLoginCodeEnabled } from './login-code-enabled';
import { mayHoldLoginCode } from './may-hold-login-code';

type UserLoginCodeProps = {
  user: FullUserFragment;
};

type IssuedLoginCode = {
  code: string;
  purl: string;
};

export function UserLoginCode({ user }: UserLoginCodeProps) {
  const { t } = useTranslation();
  const { data: settingsData } = useQuery(SettingsListDocument);
  // The panel only makes sense once the medium has login codes switched on.
  const canManage =
    useAuthorisation('CAN_MANAGE_USER_LOGIN_CODES') === true &&
    isLoginCodeEnabled(settingsData?.settings);
  // Decided on the saved roles, as the API does.
  const allowed = mayHoldLoginCode(user.roles);
  const { data, refetch } = useQuery(UserLoginCodeDocument, {
    variables: { userId: user.id },
    skip: !canManage,
  });
  const [revokeUserLoginCode, { loading: revoking }] = useMutation(
    RevokeUserLoginCodeDocument
  );
  const [reissueUserLoginCode, { loading: reissuing }] = useMutation(
    ReissueUserLoginCodeDocument
  );
  const [issued, setIssued] = useState<IssuedLoginCode | null>(null);

  if (!canManage) {
    return null;
  }

  const loginCode = data?.userLoginCode;

  const revoke = async () => {
    await revokeUserLoginCode({ variables: { userId: user.id } });
    setIssued(null);
    await refetch();
  };

  const reissue = async () => {
    const result = await reissueUserLoginCode({
      variables: { userId: user.id },
    });
    const reissued = result.data?.reissueUserLoginCode;

    if (reissued) {
      setIssued({ code: reissued.code, purl: reissued.purl });
    }

    await refetch();
  };

  return (
    <Stack
      spacing={1.5}
      sx={{ alignItems: 'flex-start' }}
    >
      <Typography
        variant="subtitle2"
        component="h3"
      >
        {t('userCreateOrEditView.loginCode.header')}
      </Typography>

      {/* A role given later leaves the code in place; the API refuses and
          revokes it when it is used. */}
      {!allowed && (
        <Alert severity={loginCode ? 'warning' : 'info'}>
          {loginCode ?
            t('userCreateOrEditView.loginCode.staffConflict')
          : t('userCreateOrEditView.loginCode.notForStaff')}
        </Alert>
      )}

      {loginCode ?
        <Typography variant="body2">
          {t('userCreateOrEditView.loginCode.status', {
            usesRemaining: loginCode.usesRemaining,
            maxUses: loginCode.maxUses,
            expiresAt: new Date(loginCode.expiresAt).toLocaleDateString(),
            lastUsedAt:
              loginCode.lastUsedAt ?
                new Date(loginCode.lastUsedAt).toLocaleString()
              : t('userCreateOrEditView.loginCode.never'),
          })}
        </Typography>
      : allowed ?
        <Typography variant="body2">
          {t('userCreateOrEditView.loginCode.none')}
        </Typography>
      : null}

      {loginCode && loginCode.secondFactor !== LoginCodeSecondFactor.None && (
        <Typography variant="body2">
          {t(
            loginCode.secondFactorAvailable ?
              'userCreateOrEditView.loginCode.secondFactorAvailable'
            : 'userCreateOrEditView.loginCode.secondFactorMissing',
            {
              factor: t(
                `settingList.loginCodeSecondFactorOptions.${loginCode.secondFactor}`
              ),
            }
          )}
        </Typography>
      )}

      <Stack
        direction="row"
        spacing={1}
      >
        <Button
          variant="outlined"
          disabled={!loginCode || revoking}
          onClick={revoke}
        >
          {t('userCreateOrEditView.loginCode.revoke')}
        </Button>

        {allowed && (
          <Button
            variant="contained"
            disabled={reissuing}
            onClick={reissue}
          >
            {t('userCreateOrEditView.loginCode.reissue')}
          </Button>
        )}
      </Stack>

      {issued && (
        <Alert severity="info">
          {t('userCreateOrEditView.loginCode.issued')}{' '}
          <strong>{issued.code}</strong>
          <br />
          <a href={issued.purl}>{issued.purl}</a>
        </Alert>
      )}
    </Stack>
  );
}
