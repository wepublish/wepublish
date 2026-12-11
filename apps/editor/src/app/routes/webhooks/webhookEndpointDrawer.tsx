import { useMutation, useQuery } from '@apollo/client/react';
import {
  type FullWebhookEndpointFragment,
  CreateWebhookEndpointDocument,
  UpdateWebhookEndpointDocument,
  WebhookEndpointDocument,
  WebhookEndpointListDocument,
  WebhookEventTypesDocument,
  WebhookNotifiableUsersDocument,
} from '@wepublish/editor/api';
import {
  FormDrawer,
  FormDrawerPanel,
  useCreateForm,
  useEditForm,
  useQueryLoader,
  useRouteDrawer,
} from '@wepublish/form/editor';
import { CanManageWebhooks } from '@wepublish/permissions';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { GeneratedToken } from '../tokens/generatedToken';
import {
  eventTypeOptions,
  fromWebhookEndpoint,
  notifyUserOptions,
  toWebhookEndpointChanges,
  toWebhookEndpointVariables,
} from './webhookEndpoint.schema';
import { webhookEndpointView, webhookRoutes } from './webhookEndpoint.view';

const writePermissions = [CanManageWebhooks.id];

type SigningSecretProps = {
  readonly secret: string;
  readonly created: string;
};

/** The one moment a signing secret can be read. */
export function SigningSecret({ secret, created }: SigningSecretProps) {
  const { t } = useTranslation();

  return (
    <GeneratedToken
      token={secret}
      created={created}
      copy={t('webhooks.panels.copySecret')}
      copied={t('webhooks.panels.secretCopied')}
      warning={t('webhooks.panels.secretWarning')}
    />
  );
}

export function WebhookEndpointCreateForm() {
  const { t } = useTranslation();
  const [secret, setSecret] = useState<string | null>(null);
  const { data } = useQuery(WebhookEventTypesDocument);
  const { data: notifiable } = useQuery(WebhookNotifiableUsersDocument);
  const [createWebhookEndpoint] = useMutation(CreateWebhookEndpointDocument, {
    refetchQueries: [WebhookEndpointListDocument],
  });
  const endpoint = useCreateForm(webhookEndpointView, {
    title: 'webhooks.panels.createEndpoint',
    // With its own label the form stays open after saving, for the secret.
    submitLabel: 'webhooks.panels.create',
    writePermissions,
    defaultValues: {
      url: '',
      description: '',
      eventTypes: [],
      includePersonalData: false,
      notifyUserIds: [],
    },
    fields: {
      eventTypes: { options: eventTypeOptions(data?.webhookEventTypes) },
      notifyUserIds: {
        options: notifyUserOptions(notifiable?.webhookNotifiableUsers),
      },
    },
    result:
      secret === null ? null : (
        <SigningSecret
          secret={secret}
          created={t('webhooks.panels.created')}
        />
      ),
    save: async values => {
      const { data: created } = await createWebhookEndpoint({
        variables: toWebhookEndpointVariables(values),
      });

      setSecret(created?.createWebhookEndpoint.secret ?? null);

      return null;
    },
  });

  return <FormDrawerPanel controller={endpoint} />;
}

type WebhookEndpointEditFormProps = {
  endpointId: string;
};

export function WebhookEndpointEditForm({
  endpointId,
}: WebhookEndpointEditFormProps) {
  const [current, setCurrent] = useState<readonly string[]>([]);
  const [told, setTold] = useState<FullWebhookEndpointFragment['notifyUsers']>(
    []
  );
  const { data } = useQuery(WebhookEventTypesDocument);
  const { data: notifiable } = useQuery(WebhookNotifiableUsersDocument);
  const loadEndpoint = useQueryLoader(
    WebhookEndpointDocument,
    { id: endpointId },
    loaded => loaded.webhookEndpoint
  );
  const [updateWebhookEndpoint] = useMutation(UpdateWebhookEndpointDocument, {
    refetchQueries: [WebhookEndpointListDocument],
  });
  const endpoint = useEditForm(webhookEndpointView, {
    title: 'webhooks.panels.editEndpoint',
    writePermissions,
    fields: {
      eventTypes: {
        options: eventTypeOptions(data?.webhookEventTypes, current),
      },
      notifyUserIds: {
        options: notifyUserOptions(notifiable?.webhookNotifiableUsers, told),
      },
    },
    load: async () => {
      const loaded = await loadEndpoint();

      setCurrent(loaded.eventTypes);
      setTold(loaded.notifyUsers);

      return fromWebhookEndpoint(loaded);
    },
    save: values =>
      updateWebhookEndpoint({
        variables: { id: endpointId, ...toWebhookEndpointChanges(values) },
      }),
  });

  return <FormDrawerPanel controller={endpoint} />;
}

export function WebhookEndpointDrawer() {
  const drawer = useRouteDrawer(webhookRoutes);

  return (
    <FormDrawer
      open={drawer.open}
      onClose={drawer.close}
      width="sm"
    >
      {drawer.mode === 'edit' && drawer.id !== undefined ?
        <WebhookEndpointEditForm
          key={drawer.id}
          endpointId={drawer.id}
        />
      : <WebhookEndpointCreateForm />}
    </FormDrawer>
  );
}
