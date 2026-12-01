import {
  CreateEngagementRuleInput,
  EngagementActionRole,
  EngagementActionType,
  EngagementAudience,
  EngagementEnforcement,
  EngagementGoal,
  EngagementPlacement,
  EngagementRequirement,
  FullEngagementRuleFragment,
  FullImageFragment,
} from '@wepublish/editor/api';
import { RichTextBlockValue } from '@wepublish/ui/editor';
import { TFunction } from 'i18next';
import { z } from 'zod';

export type EngagementActionValues = {
  type: EngagementActionType;
  label: string;
  url: string;
  style: string;
  role: EngagementActionRole;
};

export type EngagementStageValues = {
  afterArticles: number;
  placement: EngagementPlacement;
  enforcement: EngagementEnforcement;
  requirement: EngagementRequirement | null;
  previewBlocks: number | null;
  dismissible: boolean;
  collapsible: boolean;
  hideForMinutes: number;
  delaySeconds: number;
  title: string | null;
  text: string | null;
  cta: string | null;
  description?: RichTextBlockValue['richText'] | null;
  html: string | null;
  embedUrl: string | null;
  imageId: string | null;
  image: FullImageFragment | null;
  /** Shown instead of the texts. */
  blockTemplateId: string | null;
  actions: EngagementActionValues[];
};

export type EngagementRuleValues = {
  name: string;
  goal: EngagementGoal;
  active: boolean;
  priority: number;
  audiences: EngagementAudience[];
  excludedAudiences: EngagementAudience[];
  /** Only saved while readers from a link are chosen. */
  audienceUtm: string[];
  /** Only saved while members are chosen. */
  audienceMemberPlanIds: string[];
  showOnArticles: boolean;
  showOnPageIds: string[];
  includePeeredArticles: boolean;
  meterWindowDays: number | null;
  stages: EngagementStageValues[];
};

export const actionDefaults = (
  action: Partial<EngagementActionValues> = {}
): EngagementActionValues => ({
  type: EngagementActionType.Url,
  label: '',
  url: '',
  style: '',
  role: EngagementActionRole.Primary,
  ...action,
});

export const stageDefaults = (
  stage: Partial<EngagementStageValues> = {}
): EngagementStageValues => ({
  afterArticles: 0,
  placement: EngagementPlacement.Modal,
  enforcement: EngagementEnforcement.Soft,
  requirement: null,
  previewBlocks: null,
  dismissible: true,
  collapsible: false,
  hideForMinutes: 1440,
  delaySeconds: 0,
  title: null,
  text: null,
  cta: null,
  description: null,
  html: null,
  embedUrl: null,
  imageId: null,
  blockTemplateId: null,
  image: null,
  actions: [],
  ...stage,
});

/** A hard stage is the cutoff that keeps the rest of the article back. */
export const hardStage = (
  stage: Partial<EngagementStageValues> = {}
): EngagementStageValues =>
  stageDefaults({
    placement: EngagementPlacement.Cutoff,
    enforcement: EngagementEnforcement.Hard,
    requirement: EngagementRequirement.Registration,
    previewBlocks: 3,
    dismissible: false,
    ...stage,
  });

export const isHard = (stage: Pick<EngagementStageValues, 'enforcement'>) =>
  stage.enforcement === EngagementEnforcement.Hard;

/**
 * The priority of a rule that is shown before the rules it competes with.
 * Without it the more specific rule goes first, then the newest.
 */
export const SHOW_FIRST_PRIORITY = 10;

export const showsFirst = (priority: number) => priority > 0;

export const isAnnouncement = (rule: Pick<EngagementRuleValues, 'goal'>) =>
  rule.goal === EngagementGoal.Announcement;

/** Links and newsletter actions can lead to a url, cancel buttons close. */
export const actionTakesUrl = ({
  type,
  role,
}: Pick<EngagementActionValues, 'type' | 'role'>) =>
  role !== EngagementActionRole.Cancel &&
  (type === EngagementActionType.Url ||
    type === EngagementActionType.Newsletter);

/** Asks readers for their email: a newsletter wall or an in-place sign-up. */
export const usesNewsletterSignup = (
  stages: Pick<
    EngagementStageValues,
    'placement' | 'enforcement' | 'requirement' | 'actions'
  >[]
) =>
  stages.some(
    stage =>
      (isHard(stage) &&
        stage.requirement === EngagementRequirement.Newsletter) ||
      (stage.placement !== EngagementPlacement.Banner &&
        stage.actions.some(
          action =>
            action.type === EngagementActionType.Newsletter &&
            !action.url.trim()
        ))
  );

/**
 * Mirrors `validate-engagement-rule.ts`: a newsletter action without a url
 * asks for the email right in the prompt, which a banner has no room for.
 */
export const actionNeedsUrl = (
  action: Pick<EngagementActionValues, 'type' | 'role'>,
  placement: EngagementPlacement
) =>
  actionTakesUrl(action) &&
  (action.type === EngagementActionType.Url ||
    placement === EngagementPlacement.Banner);

/**
 * The stage before one that does not show later than it, e.g. step 2 after 1
 * article while step 1 waits for 5.
 */
export const outOfOrderAfter = (
  stages: Pick<EngagementStageValues, 'afterArticles'>[],
  index: number
) => {
  const previous = stages[index - 1];

  return previous && stages[index].afterArticles <= previous.afterArticles ?
      previous
    : undefined;
};

export type EngagementRuleProblem = {
  path: string;
  code: string;
  params?: Record<string, number>;
};

/**
 * The same rules as `validateEngagementRule` in `engagement-api`, with the
 * same codes: the server refuses what this lets through.
 */
export function engagementRuleProblems(
  rule: EngagementRuleValues
): EngagementRuleProblem[] {
  const problems: EngagementRuleProblem[] = [];
  const problem = (
    path: string,
    code: string,
    params?: EngagementRuleProblem['params']
  ) => problems.push(params ? { path, code, params } : { path, code });
  const announcement = isAnnouncement(rule);

  if (!rule.stages.length) {
    problem('stages', 'required');
  }

  if (announcement && rule.stages.length > 1) {
    problem('stages', 'announcementSingleStage');
  }

  rule.stages.forEach((stage, index) => {
    const path = `stages.${index}`;
    const previous = outOfOrderAfter(rule.stages, index);

    if (stage.afterArticles < 0) {
      problem(`${path}.afterArticles`, 'min');
    } else if (previous) {
      problem(`${path}.afterArticles`, 'ascending', {
        step: index,
        count: previous.afterArticles,
      });
    }

    if (announcement && stage.afterArticles !== 0) {
      problem(`${path}.afterArticles`, 'announcementFromStart');
    }

    if (isHard(stage)) {
      if (announcement) {
        problem(`${path}.enforcement`, 'announcementSoft');
      } else if (index !== rule.stages.length - 1) {
        problem(`${path}.enforcement`, 'hardNotLast');
      }

      if (stage.placement !== EngagementPlacement.Cutoff) {
        problem(`${path}.placement`, 'hardNeedsCutoff');
      }

      if (!stage.requirement) {
        problem(`${path}.requirement`, 'required');
      }

      if (stage.previewBlocks == null) {
        problem(`${path}.previewBlocks`, 'required');
      } else if (stage.previewBlocks < 0) {
        problem(`${path}.previewBlocks`, 'min');
      }

      // Only signing up gets a reader past a newsletter rule's wall.
      if (
        rule.goal === EngagementGoal.Newsletter &&
        stage.requirement &&
        stage.requirement !== EngagementRequirement.Newsletter
      ) {
        problem(`${path}.requirement`, 'newsletterWallRequired');
      }
    } else {
      if (stage.requirement) {
        problem(`${path}.requirement`, 'onlyHard');
      }

      if (stage.previewBlocks != null) {
        problem(`${path}.previewBlocks`, 'onlyHard');
      }
    }

    stage.actions.forEach((action, actionIndex) => {
      if (actionNeedsUrl(action, stage.placement) && !action.url.trim()) {
        problem(`${path}.actions.${actionIndex}.url`, 'required');
      }
    });
  });

  if (announcement) {
    if (rule.meterWindowDays != null) {
      problem('meterWindowDays', 'announcementNoMeter');
    }
  } else if (rule.meterWindowDays == null) {
    problem('meterWindowDays', 'required');
  } else if (rule.meterWindowDays < 1) {
    problem('meterWindowDays', 'min');
  }

  if (usesAudience(rule, EngagementAudience.Utm)) {
    if (!rule.audienceUtm.length) {
      problem('audienceUtm', 'required');
    } else if (!rule.audienceUtm.every(param => UTM_PARAM.test(param))) {
      problem('audienceUtm', 'utmFormat');
    }
  }

  if (
    rule.audiences.some(audience => rule.excludedAudiences.includes(audience))
  ) {
    problem('excludedAudiences', 'bothAudiences');
  }

  return problems;
}

const UTM_PARAM = /^[^=\s]+=[^=\s]+$/;

/** Whether the rule shows to the audience or leaves it out. */
export const usesAudience = (
  rule: Pick<EngagementRuleValues, 'audiences' | 'excludedAudiences'>,
  audience: EngagementAudience
) =>
  rule.audiences.includes(audience) ||
  rule.excludedAudiences.includes(audience);

const actionSchema = z.object({
  type: z.nativeEnum(EngagementActionType),
  label: z.string(),
  url: z.string(),
  style: z.string(),
  role: z.nativeEnum(EngagementActionRole),
});

// Number inputs only hold numbers: what is left to say is in our words.
const wholeNumber = (t: TFunction) =>
  z.number().int(t('engagement.validation.wholeNumber'));

const stageSchema = (t: TFunction) =>
  z.object({
    afterArticles: wholeNumber(t),
    placement: z.nativeEnum(EngagementPlacement),
    enforcement: z.nativeEnum(EngagementEnforcement),
    requirement: z.nativeEnum(EngagementRequirement).nullable(),
    previewBlocks: wholeNumber(t).nullable(),
    dismissible: z.boolean(),
    collapsible: z.boolean(),
    hideForMinutes: wholeNumber(t).min(0, t('engagement.validation.min')),
    delaySeconds: wholeNumber(t).min(0, t('engagement.validation.min')),
    title: z.string().nullable(),
    text: z.string().nullable(),
    cta: z.string().nullable(),
    description: z.custom<RichTextBlockValue['richText']>().nullable(),
    html: z.string().nullable(),
    embedUrl: z.string().nullable(),
    imageId: z.string().nullable(),
    blockTemplateId: z.string().nullable(),
    image: z.custom<FullImageFragment>().nullable(),
    actions: z.array(actionSchema),
  });

export const createEngagementRuleSchema = (
  t: TFunction
): z.ZodType<EngagementRuleValues> =>
  z
    .object({
      name: z.string().min(1, t('errorMessages.required')),
      goal: z.nativeEnum(EngagementGoal),
      active: z.boolean(),
      priority: z.number().int(),
      audiences: z.array(z.nativeEnum(EngagementAudience)),
      excludedAudiences: z.array(z.nativeEnum(EngagementAudience)),
      audienceUtm: z.array(z.string()),
      audienceMemberPlanIds: z.array(z.string()),
      showOnArticles: z.boolean(),
      showOnPageIds: z.array(z.string()),
      includePeeredArticles: z.boolean(),
      meterWindowDays: wholeNumber(t).nullable(),
      stages: z.array(stageSchema(t)),
    })
    .superRefine((rule, context) => {
      for (const { path, code, params } of engagementRuleProblems(rule)) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: path
            .split('.')
            .map(part => (/^\d+$/.test(part) ? +part : part)),
          message: t(`engagement.validation.${code}`, params),
        });
      }
    });

export const toEngagementRuleInput = ({
  stages,
  audienceMemberPlanIds,
  audienceUtm,
  ...rule
}: EngagementRuleValues): CreateEngagementRuleInput => ({
  ...rule,
  audienceMemberPlanIds:
    usesAudience(rule, EngagementAudience.Members) ? audienceMemberPlanIds : [],
  audienceUtm: usesAudience(rule, EngagementAudience.Utm) ? audienceUtm : [],
  stages: stages.map(({ image: _image, actions, ...stage }) => ({
    ...stage,
    actions: actions.map(action => ({ ...action })),
  })),
});

export const engagementRuleToValues = ({
  name,
  goal,
  active,
  priority,
  audiences,
  excludedAudiences,
  audienceUtm,
  audienceMemberPlanIds,
  showOnArticles,
  showOnPageIds,
  includePeeredArticles,
  meterWindowDays,
  stages,
}: FullEngagementRuleFragment): EngagementRuleValues => ({
  name,
  goal,
  active,
  priority,
  audiences,
  excludedAudiences,
  audienceUtm,
  audienceMemberPlanIds,
  showOnArticles,
  showOnPageIds,
  includePeeredArticles,
  meterWindowDays,
  stages: stages.map(({ id: _id, __typename, actions, image, ...stage }) => ({
    ...stage,
    image: image ?? null,
    actions: actions.map(({ type, label, url, style, role }) => ({
      type,
      label,
      url,
      style,
      role,
    })),
  })),
});

/**
 * A new, unsaved rule with the values of another one. It starts inactive, so
 * it does not show next to the original before it was adjusted.
 */
export const copyEngagementRule = (
  rule: FullEngagementRuleFragment,
  t: TFunction
): EngagementRuleValues => ({
  ...engagementRuleToValues(rule),
  name: t('engagement.copyName', { name: rule.name }),
  active: false,
});
