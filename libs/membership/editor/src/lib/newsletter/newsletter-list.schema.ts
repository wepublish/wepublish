import {
  type FullNewsletterListFragment,
  NewsletterListLockedDisplay,
} from '@wepublish/editor/api';
import {
  crossField,
  formFields,
  type FormDefaultValues,
  type FormOutput,
  type FormValues,
} from '@wepublish/form/editor';
import { z } from 'zod/v4';

const newsletterListFields = z.object({
  name: z.string().trim().min(1).meta({ label: 'newsletter.form.name' }),
  slug: z.string().trim().min(1).meta({ label: 'newsletter.form.slug' }),
  description: formFields
    .textarea()
    .nullish()
    .meta({ label: 'newsletter.form.description' }),
  active: z.boolean().default(true).meta({
    label: 'newsletter.form.active',
    helperText: 'newsletter.form.activeHelp',
  }),
  requiresSubscription: z.boolean().default(false).meta({
    label: 'newsletter.form.requiresSubscription',
    helperText: 'newsletter.form.requiresSubscriptionHelp',
  }),
  anyMemberPlan: z
    .boolean()
    .default(false)
    .meta({ label: 'newsletter.form.anyMemberPlan' }),
  memberPlanIds: formFields
    .memberPlans()
    .meta({ label: 'newsletter.form.memberPlans' }),
  autoSubscribe: z.boolean().default(true).meta({
    label: 'newsletter.form.autoSubscribe',
    helperText: 'newsletter.form.autoSubscribeHelp',
  }),
  lockedDisplay: formFields
    .radio(z.enum(NewsletterListLockedDisplay))
    .default(NewsletterListLockedDisplay.Teaser)
    .meta({
      label: 'newsletter.form.lockedDisplay',
      optionLabelPrefix: 'newsletter.form.lockedDisplayOptions.',
    }),
  lockedText: formFields
    .textarea()
    .nullish()
    .meta({ label: 'newsletter.form.lockedText' }),
  lockedLinkUrl: z.string().nullish().meta({
    label: 'newsletter.form.lockedLinkUrl',
    placeholder: 'newsletter.form.lockedLinkUrlPlaceholder',
  }),
});

export const newsletterListSchema = crossField(
  newsletterListFields,
  ['requiresSubscription', 'anyMemberPlan', 'memberPlanIds'],
  ({ requiresSubscription, anyMemberPlan, memberPlanIds }) =>
    !requiresSubscription || anyMemberPlan || memberPlanIds.length > 0,
  { path: ['memberPlanIds'], error: 'newsletter.form.memberPlansRequired' }
);

export type NewsletterListFormValues = FormValues<typeof newsletterListSchema>;

export const fromNewsletterList = ({
  memberPlans,
  name,
  slug,
  description,
  active,
  requiresSubscription,
  anyMemberPlan,
  autoSubscribe,
  lockedDisplay,
  lockedText,
  lockedLinkUrl,
}: FullNewsletterListFragment): FormDefaultValues<
  typeof newsletterListSchema
> => ({
  name,
  slug,
  description,
  active,
  requiresSubscription,
  anyMemberPlan,
  memberPlanIds: memberPlans.map(({ id }) => id),
  autoSubscribe,
  lockedDisplay,
  lockedText,
  lockedLinkUrl,
});

export const toNewsletterListVariables = (
  values: FormOutput<typeof newsletterListSchema>
) => ({
  ...values,
  description: values.description || null,
  lockedText: values.lockedText || null,
  lockedLinkUrl: values.lockedLinkUrl || null,
});

export const newsletterListTitleParams = ({
  name,
}: Pick<NewsletterListFormValues, 'name'>) => ({ list: name || '…' });
