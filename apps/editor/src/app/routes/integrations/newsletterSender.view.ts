import { formView } from '@wepublish/form/editor';

import { newsletterSenderSchema } from './newsletterSender.schema';
import { NewsletterWebhookInfo } from './newsletterWebhookInfo';

const noAutofill = { props: { autoComplete: 'one-time-code' } };

export const newsletterSenderView = formView(newsletterSenderSchema, {
  sections: [
    {
      title: 'integrations.newsletterSender.smtpSection',
      description: 'integrations.newsletterSender.relayInfo',
      fields: [
        'name',
        ['smtpHost', 'smtpPort'],
        'smtpTls',
        ['smtpUser', 'smtpPassword'],
      ],
    },
    {
      title: 'integrations.newsletterSender.senderSection',
      fields: [['fromName', 'fromAddress'], 'replyToAddress'],
    },
    {
      title: 'integrations.newsletterSender.footerSection',
      description: 'integrations.newsletterSender.footerInfo',
      fields: ['organisationName', 'postalAddress', 'phone'],
    },
    {
      title: 'integrations.newsletterSender.webhookSection',
      fields: ['trackingBaseUrl', 'webhookSecret'],
      component: NewsletterWebhookInfo,
    },
  ],
  fields: {
    smtpHost: {
      placeholder: 'integrations.newsletterSender.smtpHostPlaceholder',
    },
    smtpUser: noAutofill,
    smtpPassword: noAutofill,
    webhookSecret: noAutofill,
    trackingBaseUrl: {
      placeholder: 'integrations.newsletterSender.trackingBaseUrlPlaceholder',
    },
  },
});
