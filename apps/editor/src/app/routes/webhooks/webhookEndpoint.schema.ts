import type {
  CreateWebhookEndpointMutationVariables,
  FullWebhookEndpointFragment,
  UpdateWebhookEndpointMutationVariables,
  WebhookEventTypesQuery,
} from '@wepublish/editor/api';
import { withKind } from '@wepublish/form/core';
import {
  type FormDefaultValues,
  type FormOutput,
  formFields,
} from '@wepublish/form/editor';
import { z } from 'zod/v4';

const isHttps = (value: string) => {
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
};

export const webhookEndpointSchema = z.object({
  url: z
    .string()
    .refine(isHttps, { error: 'webhooks.panels.urlNotHttps' })
    .meta({
      label: 'webhooks.panels.url',
      helperText: 'webhooks.panels.urlHelp',
    }),
  description: z.string().meta({
    label: 'webhooks.panels.description',
    helperText: 'webhooks.panels.descriptionHelp',
  }),
  // The types come from the API, which knows what the reader may subscribe
  // to; the editor has no list of its own to check against.
  eventTypes: withKind(z.array(z.string()).min(1), 'enumArray').meta({
    label: 'webhooks.panels.eventTypes',
    helperText: 'webhooks.panels.eventTypesHelp',
  }),
  includePersonalData: formFields.switch().meta({
    label: 'webhooks.panels.includePersonalData',
    helperText: 'webhooks.panels.includePersonalDataHelp',
  }),
});

type EventTypes = WebhookEventTypesQuery['webhookEventTypes'];

/**
 * Types the endpoint already has stay selectable although the reader could
 * not add them: the API keeps them too, and dropping them here would remove
 * them on the next save.
 */
export const eventTypeOptions = (
  eventTypes: EventTypes | undefined,
  current: readonly string[] = []
) => {
  const offered = (eventTypes ?? [])
    .filter(({ type, permitted }) => permitted || current.includes(type))
    .map(({ type }) => type);

  return [...new Set([...offered, ...current])].map(type => ({
    value: type,
    label: type,
  }));
};

export const fromWebhookEndpoint = ({
  url,
  description,
  eventTypes,
  includePersonalData,
}: FullWebhookEndpointFragment): FormDefaultValues<
  typeof webhookEndpointSchema
> => ({
  url,
  description,
  eventTypes,
  includePersonalData,
});

export const toWebhookEndpointVariables = ({
  url,
  description,
  eventTypes,
  includePersonalData,
}: FormOutput<
  typeof webhookEndpointSchema
>): CreateWebhookEndpointMutationVariables => ({
  url,
  description,
  eventTypes,
  includePersonalData,
});

/** Whether an endpoint gets personal data is fixed when it is created. */
export const toWebhookEndpointChanges = ({
  url,
  description,
  eventTypes,
}: FormOutput<typeof webhookEndpointSchema>): Omit<
  UpdateWebhookEndpointMutationVariables,
  'id'
> => ({
  url,
  description,
  eventTypes,
});
