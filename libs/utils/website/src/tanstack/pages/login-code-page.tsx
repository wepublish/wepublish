import { useNavigate, useParams } from '@tanstack/react-router';

import {
  LoginCodeConfirm,
  LoginCodeStep,
} from '../../lib/components/login-code/login-code-confirm';

export type LoginCodePageOptions = {
  next?: string;
  loginPath?: string;
};

/**
 * `next/pages/login-code-page.tsx` for TanStack Start, mounted by
 * `loginCodeRoute`. Opening it redeems nothing: the reader's click does, in
 * the browser (see `LoginCodeConfirm`).
 */
export const createLoginCodePage = ({
  next = '/welcome?src=purl',
  loginPath = '/login',
}: LoginCodePageOptions = {}) =>
  function LoginCodePage() {
    const { code } = useParams({ strict: false }) as { code: string };
    const navigate = useNavigate();

    const toLoginStep = (step: LoginCodeStep) =>
      navigate({
        href: `${loginPath}?loginCode=${encodeURIComponent(code)}&${step}=1`,
        replace: true,
      });

    return (
      <LoginCodeConfirm
        code={code}
        loginPath={loginPath}
        onRedeemed={() => navigate({ href: next, replace: true })}
        onStep={toLoginStep}
      />
    );
  };
