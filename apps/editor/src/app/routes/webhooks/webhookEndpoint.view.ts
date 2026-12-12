import { formView } from '@wepublish/form/editor';

import { PersonalDataNotice } from './personalDataNotice';
import { webhookEndpointSchema } from './webhookEndpoint.schema';

export const webhookRoutes = {
  list: '/webhooks',
  create: '/webhooks/create',
  edit: '/webhooks/edit/:id',
  deliveries: '/webhooks/deliveries',
  events: '/webhooks/events',
} as const;

export const webhookEndpointView = formView(webhookEndpointSchema, {
  paths: {
    list: webhookRoutes.list,
    edit: id => `/webhooks/edit/${id}`,
  },
  sections: [
    { fields: ['url', 'description'] },
    { title: 'webhooks.panels.eventTypes', fields: ['eventTypes'] },
    {
      title: 'webhooks.panels.personalData',
      // Chosen once: the API cannot change it on an existing endpoint.
      modes: ['create'],
      fields: ['includePersonalData'],
      component: PersonalDataNotice,
    },
    { title: 'webhooks.panels.notifications', fields: ['notifyUserIds'] },
  ],
  fields: {
    eventTypes: { hideLabel: true },
    notifyUserIds: { hideLabel: true },
  },
});
