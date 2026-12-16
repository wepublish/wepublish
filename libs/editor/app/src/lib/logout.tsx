import { gql } from '@apollo/client';
import { useMutation } from '@apollo/client/react';
import { useUser } from '@wepublish/authentication/website/session';
import { getApiClientV2 } from '@wepublish/editor/api';
import {
  AuthDispatchActionType,
  AuthDispatchContext,
} from '@wepublish/ui/editor';
import { useContext, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';

const LogoutMutation = gql`
  mutation Logout {
    revokeActiveSession
  }
`;

export const Logout = () => {
  const [logout] = useMutation(LogoutMutation, {
    client: getApiClientV2(),
  });
  const { setToken } = useUser();
  const authDispatch = useContext(AuthDispatchContext);
  const navigate = useNavigate();

  useEffect(() => {
    logout()
      .catch(error => console.warn('Error logging out ', error))
      .then(() => setToken(null))
      .then(() => {
        authDispatch({ type: AuthDispatchActionType.Logout });
        navigate('/login', { replace: true });
      });
  }, [authDispatch, logout, navigate, setToken]);

  return null;
};
