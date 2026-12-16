import {
  type NewsletterSenderInput,
  type NewsletterSenderQuery,
  NewsletterSmtpTls,
} from '@wepublish/editor/api';
import {
  type FormDefaultValues,
  type FormOutput,
  formFields,
} from '@wepublish/form/editor';
import { z } from 'zod/v4';

export const newsletterSenderSchema = z.object({
  name: z.string().nullish().meta({
    label: 'integrations.newsletterSender.name',
  }),
  smtpHost: z.string().trim().min(1).meta({
    label: 'integrations.newsletterSender.smtpHost',
  }),
  smtpPort: z.int().min(1).max(65535).meta({
    label: 'integrations.newsletterSender.smtpPort',
  }),
  smtpTls: z.enum(NewsletterSmtpTls).meta({
    label: 'integrations.newsletterSender.smtpTls',
    description: 'integrations.newsletterSender.smtpTlsInfo',
    optionLabelPrefix: 'integrations.newsletterSender.tls.',
  }),
  smtpUser: z.string().nullish().meta({
    label: 'integrations.newsletterSender.smtpUser',
  }),
  smtpPassword: formFields.secret().meta({
    label: 'integrations.newsletterSender.smtpPassword',
  }),
  fromName: z.string().trim().min(1).meta({
    label: 'integrations.newsletterSender.fromName',
  }),
  fromAddress: z.email().meta({
    label: 'integrations.newsletterSender.fromAddress',
  }),
  replyToAddress: z.email().or(z.literal('')).nullish().meta({
    label: 'integrations.newsletterSender.replyToAddress',
    description: 'integrations.newsletterSender.replyToAddressInfo',
  }),
  organisationName: z.string().trim().min(1).meta({
    label: 'integrations.newsletterSender.organisationName',
  }),
  postalAddress: formFields.textarea().trim().min(1).meta({
    label: 'integrations.newsletterSender.postalAddress',
    description: 'integrations.newsletterSender.postalAddressInfo',
  }),
  phone: z.string().nullish().meta({
    label: 'integrations.newsletterSender.phone',
  }),
  trackingBaseUrl: z.url().or(z.literal('')).nullish().meta({
    label: 'integrations.newsletterSender.trackingBaseUrl',
    description: 'integrations.newsletterSender.trackingBaseUrlInfo',
  }),
  webhookSecret: formFields.secret().meta({
    label: 'integrations.newsletterSender.webhookSecret',
    description: 'integrations.newsletterSender.webhookSecretInfo',
  }),
});

export type NewsletterSender = NonNullable<
  NewsletterSenderQuery['newsletterSender']
>;

/** Brevo's relay, the only one there is; a new sender starts from it. */
const NEW_SENDER: FormDefaultValues<typeof newsletterSenderSchema> = {
  name: null,
  smtpHost: '',
  smtpPort: 587,
  smtpTls: NewsletterSmtpTls.Starttls,
  smtpUser: null,
  fromName: '',
  fromAddress: '',
  replyToAddress: null,
  organisationName: '',
  postalAddress: '',
  phone: null,
  trackingBaseUrl: null,
};

/** Secrets never come back, so their fields always start empty. */
export const fromNewsletterSender = (
  sender: NewsletterSender | null
): FormDefaultValues<typeof newsletterSenderSchema> =>
  sender ?
    {
      name: sender.name,
      smtpHost: sender.smtpHost,
      smtpPort: sender.smtpPort,
      smtpTls: sender.smtpTls,
      smtpUser: sender.smtpUser,
      fromName: sender.fromName,
      fromAddress: sender.fromAddress,
      replyToAddress: sender.replyToAddress,
      organisationName: sender.organisationName,
      postalAddress: sender.postalAddress,
      phone: sender.phone,
      trackingBaseUrl: sender.trackingBaseUrl,
    }
  : NEW_SENDER;

/**
 * An empty secret is left out, which keeps the stored one. Empty optional
 * texts are sent as null, which clears them.
 */
export const toNewsletterSenderInput = (
  values: FormOutput<typeof newsletterSenderSchema>
): NewsletterSenderInput => ({
  name: values.name || null,
  smtpHost: values.smtpHost,
  smtpPort: values.smtpPort,
  smtpTls: values.smtpTls,
  smtpUser: values.smtpUser || null,
  smtpPassword: values.smtpPassword,
  fromName: values.fromName,
  fromAddress: values.fromAddress,
  replyToAddress: values.replyToAddress || null,
  organisationName: values.organisationName,
  postalAddress: values.postalAddress,
  phone: values.phone || null,
  trackingBaseUrl: values.trackingBaseUrl || null,
  webhookSecret: values.webhookSecret,
});
