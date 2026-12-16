import { NewsletterListLockedDisplay } from '@wepublish/editor/api';
import {
  formView,
  type FormViewConfig,
  uniqueConstraint,
} from '@wepublish/form/editor';

import { NewsletterListBackfill } from './newsletter-list-backfill';
import {
  type NewsletterListFormValues,
  newsletterListSchema,
} from './newsletter-list.schema';

const isPublic = ({ requiresSubscription }: NewsletterListFormValues) =>
  !requiresSubscription;

const memberPlansLocked = ({ anyMemberPlan }: NewsletterListFormValues) =>
  anyMemberPlan === true;

const promotionHidden = ({
  requiresSubscription,
  lockedDisplay,
}: NewsletterListFormValues) =>
  !requiresSubscription || lockedDisplay === NewsletterListLockedDisplay.Hidden;

const newsletterListOptions = (
  backfill: boolean
): FormViewConfig<typeof newsletterListSchema> => ({
  paths: {
    list: '/newsletters',
    edit: id => `/newsletters/edit/${id}`,
  },
  sections: [
    {
      title: 'newsletter.form.general',
      fields: [['name', 'slug'], 'description', 'active'],
    },
    {
      title: 'newsletter.form.access',
      fields: [
        'requiresSubscription',
        'anyMemberPlan',
        'memberPlanIds',
        'autoSubscribe',
      ],
    },
    {
      title: 'newsletter.form.lockedDisplay',
      description: 'newsletter.form.lockedDisplayHelp',
      hidden: isPublic,
      fields: ['lockedDisplay', 'lockedText', 'lockedLinkUrl'],
    },
    ...(backfill ?
      [
        {
          title: 'newsletter.backfill.title',
          description: 'newsletter.backfill.help',
          modes: ['edit' as const],
          hidden: isPublic,
          component: NewsletterListBackfill,
        },
      ]
    : []),
  ],
  fields: {
    anyMemberPlan: { hidden: isPublic },
    memberPlanIds: { hidden: isPublic, disabled: memberPlansLocked },
    autoSubscribe: { hidden: isPublic },
    lockedDisplay: { hideLabel: true },
    lockedText: { hidden: promotionHidden },
    lockedLinkUrl: { hidden: promotionHidden },
  },
  serverErrors: [
    {
      match: uniqueConstraint('slug'),
      path: 'slug',
      error: 'newsletter.form.slugTaken',
    },
  ],
});

export const newsletterListView = formView(
  newsletterListSchema,
  newsletterListOptions(false)
);

export const newsletterListViewWithBackfill = formView(
  newsletterListSchema,
  newsletterListOptions(true)
);
