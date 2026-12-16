import {
  EngagementActionRole,
  EngagementActionType,
  EngagementAudience,
  EngagementEnforcement,
  EngagementGoal,
  EngagementPlacement,
  EngagementRequirement,
  FullImageFragment,
} from '@wepublish/editor/api';
import {
  type FormDefaultValues,
  type FormOutput,
  type FormValues,
  formFields,
} from '@wepublish/form/editor';
import { z } from 'zod/v4';
import {
  EngagementRuleValues,
  EngagementStageValues,
  SHOW_FIRST_PRIORITY,
  engagementRuleProblems,
  showsFirst,
  stageDefaults,
} from './engagement-rule-values';

/** "Show to" picks everyone or one audience; the API keeps a list. */
export const EVERYONE = 'EVERYONE';

export const AudienceChoice = { EVERYONE, ...EngagementAudience } as const;

type StageDescription = NonNullable<EngagementStageValues['description']>;

const actionSchema = z.object({
  type: z.enum(EngagementActionType).default(EngagementActionType.Url).meta({
    label: 'engagement.form.actionType',
    optionLabelPrefix: 'engagement.actionType.',
  }),
  role: z
    .enum(EngagementActionRole)
    .default(EngagementActionRole.Primary)
    .meta({
      label: 'engagement.form.actionRole',
      optionLabelPrefix: 'engagement.actionRole.',
    }),
  label: z.string().meta({
    label: 'engagement.form.actionLabel',
    placeholder: 'engagement.form.actionLabelDefault',
  }),
  url: z.string().meta({ label: 'engagement.form.actionUrl' }),
  style: z.string().default(''),
});

const stageSchema = z.object({
  afterArticles: z.int().min(0).default(0).meta({
    label: 'engagement.form.afterArticles',
    description: 'engagement.form.afterArticlesInfo',
  }),
  placement: z
    .enum(EngagementPlacement)
    .default(EngagementPlacement.Modal)
    .meta({
      label: 'engagement.form.placement',
      description: 'engagement.form.placementInfo',
      optionLabelPrefix: 'engagement.placement.',
    }),
  hard: formFields.switch().default(false).meta({
    label: 'engagement.form.hard',
    description: 'engagement.form.hardInfo',
  }),
  requirement: z.enum(EngagementRequirement).nullish().meta({
    label: 'engagement.form.requirement',
    description: 'engagement.form.requirementInfo',
    optionLabelPrefix: 'engagement.requirement.',
  }),
  previewBlocks: z.int().min(0).nullish().meta({
    label: 'engagement.form.previewBlocks',
    description: 'engagement.form.previewBlocksInfo',
  }),
  title: z.string().nullish().meta({ label: 'engagement.form.title' }),
  blockTemplateId: z.string().nullish().meta({
    label: 'engagement.form.useBlockTemplate',
    description: 'engagement.form.useBlockTemplateInfo',
  }),
  description: formFields
    .richText<StageDescription>()
    .nullish()
    .meta({ label: 'engagement.form.description' }),
  text: z.string().nullish().meta({ label: 'engagement.form.text' }),
  dismissible: formFields.switch().default(true).meta({
    label: 'engagement.form.dismissible',
    description: 'engagement.form.dismissibleInfo',
  }),
  collapsible: formFields.switch().default(false).meta({
    label: 'engagement.form.collapsible',
    description: 'engagement.form.collapsibleInfo',
  }),
  actions: z.array(actionSchema).meta({
    label: 'engagement.form.actions',
    description: 'engagement.form.actionsInfo',
  }),
  cta: z.string().nullish().meta({
    label: 'engagement.form.cta',
    description: 'engagement.form.ctaInfo',
  }),
  image: formFields
    .image<FullImageFragment>()
    .nullish()
    .meta({ label: 'engagement.form.image' }),
  html: formFields.textarea().nullish().meta({
    label: 'engagement.form.html',
    description: 'engagement.form.htmlInfo',
  }),
  embedUrl: z.string().nullish().meta({
    label: 'engagement.form.embedUrl',
    description: 'engagement.form.embedUrlInfo',
  }),
  hideForMinutes: z.int().min(0).default(1440).meta({
    label: 'engagement.form.hideForMinutes',
    description: 'engagement.form.hideForMinutesInfo',
  }),
  delaySeconds: z
    .int()
    .min(0)
    .default(0)
    .meta({ label: 'engagement.form.delaySeconds' }),
});

const ruleFields = z.object({
  name: z.string().trim().min(1).meta({ label: 'engagement.form.name' }),
  active: formFields
    .switch()
    .default(false)
    .meta({ label: 'engagement.form.active' }),
  goal: formFields
    .radio(z.enum(EngagementGoal))
    .default(EngagementGoal.Announcement)
    .meta({ label: 'engagement.form.goal' }),
  showFirst: formFields.switch().default(false).meta({
    label: 'engagement.form.showFirst',
    helperText: 'engagement.form.showFirstInfo',
  }),
  audience: formFields
    .radio(z.enum(AudienceChoice))
    .default(EVERYONE)
    .meta({ label: 'engagement.form.audienceOnly' }),
  excludedAudiences: z.array(z.enum(EngagementAudience)).meta({
    label: 'engagement.form.audienceExcept',
  }),
  audienceMemberPlanIds: formFields
    .memberPlans()
    .meta({ label: 'engagement.form.audienceMemberPlans' }),
  audienceUtm: z.array(z.string()).meta({
    label: 'engagement.form.audienceUtm',
    helperText: 'engagement.form.audienceUtmHint',
  }),
  showOnArticles: formFields
    .switch()
    .default(true)
    .meta({ label: 'engagement.form.showOnArticles' }),
  showOnPageIds: formFields
    .pages()
    .meta({ label: 'engagement.form.showOnPages' }),
  meterWindowDays: z.int().min(1).nullish().meta({
    label: 'engagement.form.meterWindowDays',
    description: 'engagement.form.meterWindowDaysInfo',
  }),
  includePeeredArticles: formFields.switch().default(false).meta({
    label: 'engagement.form.includePeeredArticles',
    description: 'engagement.form.includePeeredArticlesInfo',
  }),
  // Arrays sync whole, and a stage's html and embedUrl must not come from a co-editor.
  stages: z
    .array(stageSchema)
    .meta({ label: 'engagement.form.presentation', secret: true }),
});

type RuleFormValues = FormValues<typeof ruleFields>;

// The form keeps a restricting stage as a switch: its problems belong there.
const fieldOf = (path: string) => path.replace(/\.enforcement$/, '.hard');

export const engagementRuleSchema = ruleFields.superRefine(
  (values, context) => {
    for (const { path, code, params } of engagementRuleProblems(
      toRuleValues(values)
    )) {
      context.addIssue({
        code: 'custom',
        path: fieldOf(path)
          .split('.')
          .map(part => (/^\d+$/.test(part) ? +part : part)),
        message: `engagement.validation.${code}`,
        ...(params ? { params } : {}),
      });
    }
  }
);

export type EngagementRuleFormValues = FormValues<typeof engagementRuleSchema>;
export type EngagementRuleFormOutput = FormOutput<typeof engagementRuleSchema>;

export const toFormStage = ({
  enforcement,
  imageId: _imageId,
  ...stage
}: EngagementStageValues) => ({
  ...stage,
  hard: enforcement === EngagementEnforcement.Hard,
});

export const fromRuleValues = ({
  priority,
  audiences,
  stages,
  ...rule
}: EngagementRuleValues): FormDefaultValues<typeof engagementRuleSchema> => ({
  ...rule,
  showFirst: showsFirst(priority),
  audience: audiences[0] ?? EVERYONE,
  stages: stages.map(toFormStage),
});

const orNull = (text: string | null | undefined) => text || null;

/**
 * The rule the form describes. It also reads the values while they are
 * edited, for the summaries and conflicts, so empty fields are tolerated.
 */
export const toRuleValues = ({
  showFirst,
  audience,
  stages,
  ...rule
}: Partial<RuleFormValues>): EngagementRuleValues => ({
  name: rule.name ?? '',
  goal: rule.goal ?? EngagementGoal.Announcement,
  active: rule.active ?? false,
  priority: showFirst ? SHOW_FIRST_PRIORITY : 0,
  audiences: audience && audience !== EVERYONE ? [audience] : [],
  excludedAudiences: (rule.excludedAudiences ?? []).filter(
    (audience): audience is EngagementAudience => audience != null
  ),
  audienceUtm: rule.audienceUtm ?? [],
  audienceMemberPlanIds: rule.audienceMemberPlanIds ?? [],
  showOnArticles: rule.showOnArticles ?? true,
  showOnPageIds: rule.showOnPageIds ?? [],
  includePeeredArticles: rule.includePeeredArticles ?? false,
  meterWindowDays: rule.meterWindowDays ?? null,
  stages: (stages ?? []).map(({ hard, image, actions, ...stage }) =>
    stageDefaults({
      afterArticles: stage.afterArticles ?? 0,
      placement: stage.placement ?? EngagementPlacement.Modal,
      enforcement:
        hard ? EngagementEnforcement.Hard : EngagementEnforcement.Soft,
      requirement: stage.requirement ?? null,
      previewBlocks: stage.previewBlocks ?? null,
      dismissible: stage.dismissible ?? true,
      collapsible: stage.collapsible ?? false,
      hideForMinutes: stage.hideForMinutes ?? 1440,
      delaySeconds: stage.delaySeconds ?? 0,
      title: orNull(stage.title),
      text: orNull(stage.text),
      cta: orNull(stage.cta),
      description: stage.description ?? null,
      html: orNull(stage.html),
      embedUrl: orNull(stage.embedUrl),
      blockTemplateId: orNull(stage.blockTemplateId),
      image: image ?? null,
      imageId: image?.id ?? null,
      actions: (actions ?? []).map(action => ({
        type: action.type ?? EngagementActionType.Url,
        label: action.label ?? '',
        url: action.url ?? '',
        style: action.style ?? '',
        role: action.role ?? EngagementActionRole.Primary,
      })),
    })
  ),
});

export const requirementForGoal = (goal: EngagementGoal | null | undefined) =>
  goal === EngagementGoal.Newsletter ?
    EngagementRequirement.Newsletter
  : EngagementRequirement.Registration;
