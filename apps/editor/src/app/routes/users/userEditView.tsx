import { useMutation } from '@apollo/client/react';
import {
  type FullUserFragment,
  UpdateUserDocument,
  UserDocument,
} from '@wepublish/editor/api';
import { FormPage, useEditForm, useQueryLoader } from '@wepublish/form/editor';
import { CanCreateUser } from '@wepublish/permissions';
import { PermissionControl, useFeature } from '@wepublish/ui/editor';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router-dom';

import {
  fromUser,
  toUpdateUserVariables,
  userTitleParams,
} from './user.schema';
import { editUserViews } from './user.view';
import { userPermissions } from './userCreateView';
import { useUserRoleField } from './userRoleOptions';

type UserEditFormProps = {
  userId: string;
};

export function UserEditForm({ userId }: UserEditFormProps) {
  const { t } = useTranslation();
  const paperLetters = useFeature('paper-letters');
  const [loaded, setLoaded] = useState<FullUserFragment | null>(null);
  const managed = loaded?.managedByWepublishLogin === true;
  const emailQuality = loaded?.emailQuality;
  const roleIds = useUserRoleField(loaded?.roles);
  const loadUser = useQueryLoader(
    UserDocument,
    { id: userId },
    data => data.user
  );
  const [updateUser] = useMutation(UpdateUserDocument);
  const view =
    editUserViews[
      `${managed ? 'managed' : 'standard'}${paperLetters ? 'WithLetters' : ''}`
    ];
  const user = useEditForm(view, {
    title: 'userCreateOrEditView.editTitle',
    collab: false,
    writePermissions: [CanCreateUser.id],
    titleParams: userTitleParams,
    subtitle:
      managed ? t('userCreateOrEditView.managedByWepublishLogin') : undefined,
    readOnly: managed,
    fields: {
      roleIds,
      email: {
        helperText:
          emailQuality ?
            t('userCreateOrEditView.emailQuality', {
              level: t(`mailSend.emailSegments.${emailQuality.level}`),
              reason: emailQuality.reason,
              since: new Date(emailQuality.since).toLocaleDateString(),
            })
          : undefined,
      },
    },
    load: async () => {
      const record = await loadUser();

      if (!record) {
        throw new Error('');
      }

      setLoaded(record);

      return fromUser(record);
    },
    save: values =>
      updateUser({
        variables: toUpdateUserVariables(
          userId,
          loaded?.emailVerifiedAt ?? null,
          values
        ),
      }),
  });

  return <FormPage controller={user} />;
}

export function UserEditView() {
  const { id = '' } = useParams();

  return (
    <PermissionControl
      qualifyingPermissions={userPermissions}
      showRejectionMessage
    >
      <UserEditForm
        key={id}
        userId={id}
      />
    </PermissionControl>
  );
}
