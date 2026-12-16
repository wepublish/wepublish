/**
 * `alpha`: switched on for one medium while it is being built.
 * `beta`: usable, switched on for media that asked for it.
 */
export type FeatureStage = 'alpha' | 'beta';

export type Feature = {
  key: string;
  description: string;
  stage: FeatureStage;
};

/**
 * One validates the keys a CMS reports with the same pattern, so a key that
 * passes here is never refused there.
 */
export const FEATURE_KEY_PATTERN = /^[a-z][a-z0-9-]{1,47}$/;

/**
 * Features that ship dark and are switched on per medium in We.Publish One.
 * A feature that is ready for every medium is removed from this list together
 * with its `@Feature` / `useFeature` checks; it is then simply on.
 */
export const FEATURES = [
  {
    key: 'newsletter-editor',
    description: 'Newsletter editor: build issues and push them to Mailchimp',
    stage: 'alpha',
  },
  {
    key: 'profile-subscription-history',
    description:
      'Profile: subscriptions with their latest invoices as one table, and an edit page per subscription',
    stage: 'alpha',
  },
  {
    key: 'paper-letters',
    description:
      'Printed letters: letter provider and pdf renderer integrations, letter layouts, the letter channel in the communication tool',
    stage: 'beta',
  },
  {
    key: 'paper-letter-flow',
    description:
      'Per-user delivery mode: automated subscription mails printed as letters, with suggestions from the email quality',
    stage: 'alpha',
  },
  {
    key: 'editor-renewal-provider-invoice',
    description:
      'Editor renew and reactivate: the invoice is created at the payment provider and the invoice-creation mail or letter is sent, as the nightly job does',
    stage: 'alpha',
  },
  {
    key: 'video-audio-uploads',
    description: 'Media: video and audio libraries with uploads',
    stage: 'alpha',
  },
  {
    key: 'print-export',
    description:
      'Print issue export: the recipient list of a magazine issue from subscriptions and bexio as CSV, with issue tracking and a copies quota',
    stage: 'alpha',
  },
  {
    key: 'legacy-subscriptions',
    description:
      'Legacy subscriptions: filter imported subscriptions that were not paid for here yet, message them, and give them their own communication flow',
    stage: 'alpha',
  },
  {
    key: 'newsletter-lists',
    description:
      'Newsletter lists: subscriber lists with double opt-in and auto-subscribe, the newsletter section of the website profile',
    stage: 'alpha',
  },
  {
    key: 'newsletter-smtp',
    description:
      'Newsletter delivery over SMTP: send issues to a newsletter list through the queue, with tracking and reports',
    stage: 'alpha',
  },
  {
    key: 'gift-codes',
    description: 'Sell gift codes for member plans',
    stage: 'alpha',
  },
] as const satisfies readonly Feature[];

export type FeatureKey = (typeof FEATURES)[number]['key'];

export const isKnownFeature = (
  key: string,
  registry: readonly Feature[] = FEATURES
): boolean => registry.some(feature => feature.key === key);
