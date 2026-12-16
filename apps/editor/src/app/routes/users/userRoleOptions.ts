import { useQuery } from '@apollo/client/react';
import {
  type FullUserRoleFragment,
  UserRoleListDocument,
} from '@wepublish/editor/api';
import { permissionsNotHeld } from '@wepublish/permissions';
import { AuthContext } from '@wepublish/ui/editor';
import { useContext } from 'react';

const noRoles: FullUserRoleFragment[] = [];

const idsOf = (role: FullUserRoleFragment) =>
  role.permissions.map(({ id }) => id);

export function useUserRoleField(assigned: FullUserRoleFragment[] = noRoles) {
  const held = useContext(AuthContext)?.session?.sessionRoles?.flatMap(idsOf);
  const { data, loading } = useQuery(UserRoleListDocument, {
    variables: { take: 200 },
  });
  const listed = data?.userRoles.nodes ?? noRoles;
  const missing = assigned.filter(
    role => !listed.some(({ id }) => id === role.id)
  );

  return {
    disabled: loading,
    options: [...listed, ...missing].map(role => ({
      value: role.id,
      label: role.name,
      disabled: !!held && permissionsNotHeld(idsOf(role), held).length > 0,
    })),
  };
}
