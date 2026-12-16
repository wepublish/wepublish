import {
  EngagementAudience,
  EngagementEnforcement,
  EngagementGoal,
  EngagementPlacement,
} from '@wepublish/editor/api';
import {
  type FormValues,
  bindComponent,
  formView,
} from '@wepublish/form/editor';
import { ENGAGEMENT_PATH } from './engagement-rule-list';
import {
  engagementRuleSchema,
  toFormStage,
  toRuleValues,
} from './engagement-rule.schema';
import {
  GoalNotes,
  audienceLabel,
  goalLabel,
  shownToOptions,
  useAudienceLabel,
} from './engagement-rule-sections';
import {
  ActionLayout,
  BlockTemplateField,
  StageLayout,
  StagesField,
} from './engagement-rule-stages';
import { stageDefaults, usesAudience } from './engagement-rule-values';

type RuleForm = FormValues<typeof engagementRuleSchema>;

export const engagementRuleView = formView(engagementRuleSchema, {
  paths: {
    list: ENGAGEMENT_PATH,
    edit: id => `${ENGAGEMENT_PATH}/edit/${id}`,
  },
  sections: [
    {
      title: 'engagement.form.goal',
      fields: ['name', 'active', 'goal'],
      component: GoalNotes,
      covers: ['showFirst'],
    },
    {
      title: 'engagement.form.presentation',
      fields: ['stages'],
    },
    {
      title: 'engagement.form.audience',
      placement: 'aside',
      fields: [
        'audience',
        'excludedAudiences',
        'audienceMemberPlanIds',
        'audienceUtm',
      ],
    },
    {
      title: 'engagement.form.trigger',
      placement: 'aside',
      fields: [
        'showOnArticles',
        'showOnPageIds',
        'meterWindowDays',
        'includePeeredArticles',
      ],
    },
  ],
  fields: {
    goal: {
      hideLabel: true,
      optionLabel: goalLabel,
      // Runs before the goal changes, while the previous one can be read.
      guard: (goal, { getValues, setValue }) => {
        const { audiences, excludedAudiences } = toRuleValues(getValues());

        // Membership prompts are for readers who are no members yet.
        if (
          (goal === EngagementGoal.Membership) !==
            (getValues('goal') === EngagementGoal.Membership) &&
          !audiences.includes(EngagementAudience.Members)
        ) {
          setValue(
            'excludedAudiences',
            Object.values(EngagementAudience).filter(audience =>
              audience === EngagementAudience.Members ?
                goal === EngagementGoal.Membership
              : excludedAudiences.includes(audience)
            )
          );
        }

        return true;
      },
      onValueChange: (goal, { getValues, setValue }) => {
        const current = toRuleValues(getValues());

        if (goal === EngagementGoal.Announcement) {
          // One message from the first article on, without a meter.
          const [first] = current.stages;

          setValue('stages', [
            toFormStage(
              stageDefaults({
                ...(first ?? {}),
                afterArticles: 0,
                placement:
                  first && first.placement !== EngagementPlacement.Cutoff ?
                    first.placement
                  : EngagementPlacement.Banner,
                enforcement: EngagementEnforcement.Soft,
                requirement: null,
                previewBlocks: null,
                dismissible: true,
              })
            ),
          ]);
          setValue('meterWindowDays', null);
        } else if (current.meterWindowDays == null) {
          setValue('meterWindowDays', 30);
        }
      },
    },
    audience: { optionLabel: audienceLabel, options: shownToOptions },
    excludedAudiences: {
      helperText: ({ goal }) =>
        goal === EngagementGoal.Newsletter ?
          'engagement.form.audienceNewsletterImplied'
        : undefined,
    },
    audienceMemberPlanIds: {
      hidden: values =>
        !usesAudience(toRuleValues(values), EngagementAudience.Members),
    },
    audienceUtm: {
      hidden: values =>
        !usesAudience(toRuleValues(values), EngagementAudience.Utm),
    },
    meterWindowDays: {
      hidden: ({ goal }) => goal === EngagementGoal.Announcement,
    },
    stages: { component: bindComponent(StagesField) },
    'stages.*': { layout: StageLayout },
    'stages.*.blockTemplateId': {
      component: bindComponent(BlockTemplateField),
    },
    'stages.*.actions.*': { layout: ActionLayout },
  },
});

/** Option labels that need the translator: "Exclude" names the audiences as data. */
export const useEngagementRuleFields = () => {
  const labelOf = useAudienceLabel();

  return {
    excludedAudiences: {
      // Excluding who it is shown to would leave nobody.
      options: ({ audience }: RuleForm) =>
        Object.values(EngagementAudience)
          .filter(other => other !== audience)
          .map(value => ({ value, label: labelOf(value) })),
    },
  };
};
