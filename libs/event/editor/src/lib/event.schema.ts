import {
  EditorBlockType,
  EventScheduleType,
  EventSpecialRate,
  EventStatus,
  TagType,
} from '@wepublish/editor/api';
import {
  blocksTextLength,
  characterCount,
  EVENT_DESCRIPTION_MAX_LENGTH,
  EVENT_NAME_MAX_LENGTH,
  EVENT_PRINT_DESCRIPTION_MAX_LENGTH,
  EVENT_TAGS_MAX,
  EVENT_TAGS_MIN,
  eventNameSchema,
  eventPrintDescriptionSchema,
  eventRateSchema,
  eventScheduleProblems,
  eventTagIdsSchema,
  lastSchedulableDay,
  TICKETING_URL_SCHEMES,
  ticketingUrlSchema,
} from '@wepublish/event/schedule';
import { type FormOutput, formFields } from '@wepublish/form/editor';
import { BlockValue, ListValue } from '@wepublish/ui/editor';
import { z } from 'zod/v4';

import { SchedulePreviewProblem } from './schedule/occurrence-preview';
import {
  emptyScheduleForm,
  ExplicitDateForm,
  scheduleFromForm,
} from './schedule/schedule-form';
import {
  scheduleProblemKey,
  scheduleProblemPath,
} from './schedule/schedule-problems';

export const EVENT_IMAGE_CAPTION_MAX_LENGTH = 125;
export const EVENT_IMAGE_ALT_TEXT_MAX_LENGTH = 125;

export type EventImageRef = {
  id: string;
  thumbURL?: string | null;
  squareURL?: string | null;
  title?: string | null;
  filename?: string | null;
  description?: string | null;
  focalPointX?: number | null;
  focalPointY?: number | null;
};

export type EventImageForm = {
  image: EventImageRef;
  caption: string;
  altText: string;
  isMain: boolean;
};

export type EventOrganizationOption = { id: string; name: string };
export type EventOwnerOption = { id: string; name: string };
export type EventPlaceOption = {
  id: string;
  name: string;
  zip?: string | null;
  city?: string | null;
};

const richTextOf = (block: BlockValue) =>
  block.type === EditorBlockType.RichText ?
    [{ type: 'richText', richText: block.value.richText }]
  : [];

export const eventDescriptionLength = (blocks: BlockValue[]) =>
  blocksTextLength(blocks.flatMap(richTextOf));

const horizonDay = (now: Date) => {
  const { year, month, day } = lastSchedulableDay(now);

  return new Date(year, month - 1, day);
};

const span = {
  continuous: z.object({
    dateFrom: z
      .string()
      .meta({ label: 'agenda.schedule.span.continuous.dateFrom' }),
    timeFrom: z
      .string()
      .meta({ label: 'agenda.schedule.span.continuous.timeFrom' }),
    dateTo: z
      .string()
      .meta({ label: 'agenda.schedule.span.continuous.dateTo' }),
    timeTo: z
      .string()
      .meta({ label: 'agenda.schedule.span.continuous.timeTo' }),
    openingTime: z.string().meta({
      label: 'agenda.schedule.openingTime',
      helperText: 'agenda.schedule.optional',
    }),
  }),
  weekly: z.object({
    dateFrom: z
      .string()
      .meta({ label: 'agenda.schedule.span.weekly.dateFrom' }),
    timeFrom: z
      .string()
      .meta({ label: 'agenda.schedule.span.weekly.timeFrom' }),
    dateTo: z.string().meta({ label: 'agenda.schedule.span.weekly.dateTo' }),
    timeTo: z.string().meta({
      label: 'agenda.schedule.span.weekly.timeTo',
      helperText: 'agenda.schedule.overnight',
    }),
    openingTime: z.string().meta({
      label: 'agenda.schedule.openingTime',
      helperText: 'agenda.schedule.optional',
    }),
    weekDays: z.array(z.number()).meta({ label: 'agenda.schedule.weekDays' }),
  }),
};

const scheduleSchema = z
  .object({
    scheduleType: z
      .enum(EventScheduleType)
      .meta({ label: 'agenda.schedule.legend' }),
    continuous: span.continuous,
    weekly: span.weekly,
    explicit: z.custom<ListValue<ExplicitDateForm>[]>(),
  })
  .superRefine((schedule, ctx) => {
    const now = new Date();
    const { schedule: input, incomplete } = scheduleFromForm(schedule);
    const problems: SchedulePreviewProblem[] =
      incomplete ? ['IncompleteDates'] : eventScheduleProblems(input, now);

    for (const problem of problems) {
      ctx.addIssue({
        code: 'custom',
        message: scheduleProblemKey(problem),
        path: scheduleProblemPath(problem, schedule.scheduleType),
        params:
          problem === 'BeyondScheduleHorizon' ?
            { date: horizonDay(now) }
          : undefined,
      });
    }
  })
  .default(emptyScheduleForm);

const imagesSchema = z
  .custom<ListValue<EventImageForm>[]>()
  .superRefine((rows, ctx) => {
    rows.forEach(({ value }, index) => {
      if (characterCount(value.caption) > EVENT_IMAGE_CAPTION_MAX_LENGTH) {
        ctx.addIssue({
          code: 'custom',
          message: 'agenda.form.errors.captionTooLong',
          path: [index, 'value', 'caption'],
          params: { max: EVENT_IMAGE_CAPTION_MAX_LENGTH },
        });
      }
    });
  })
  .default(() => []);

const tagIdsProblem = (tagIds: string[]) =>
  tagIds.length < EVENT_TAGS_MIN ?
    {
      message: 'agenda.form.errors.tagsRequired',
      params: { min: EVENT_TAGS_MIN },
    }
  : tagIds.length > EVENT_TAGS_MAX ?
    {
      message: 'agenda.form.errors.tagsTooMany',
      params: { max: EVENT_TAGS_MAX },
    }
  : { message: 'agenda.form.errors.tagsDistinct' };

export const eventSchema = z.object({
  name: z
    .string()
    .refine(name => name.trim() !== '', {
      error: 'agenda.form.errors.nameRequired',
      abort: true,
    })
    .refine(name => eventNameSchema.safeParse(name).success, {
      error: 'agenda.form.errors.nameTooLong',
      params: { max: EVENT_NAME_MAX_LENGTH },
    })
    .meta({
      label: 'agenda.editor.name',
      placeholder: 'agenda.editor.namePlaceholder',
    }),
  printDescription: formFields
    .textarea()
    .refine(value => eventPrintDescriptionSchema.safeParse(value).success, {
      error: 'agenda.form.errors.printDescriptionTooLong',
      params: { max: EVENT_PRINT_DESCRIPTION_MAX_LENGTH },
    })
    .meta({ label: 'agenda.editor.printDescription' }),
  blocks: z
    .custom<BlockValue[]>()
    .refine(
      blocks => eventDescriptionLength(blocks) <= EVENT_DESCRIPTION_MAX_LENGTH,
      {
        error: 'agenda.form.errors.descriptionTooLong',
        params: { max: EVENT_DESCRIPTION_MAX_LENGTH },
      }
    )
    .default(() => []),
  images: imagesSchema.meta({ label: 'agenda.images.title' }),
  status: z.enum(EventStatus).default(EventStatus.Confirmed).meta({
    label: 'agenda.editor.status',
    helperText: 'agenda.editor.statusHelp',
    optionLabelPrefix: 'agenda.status.',
  }),
  place: z
    .custom<EventPlaceOption>()
    .nullable()
    .meta({ label: 'agenda.form.place' }),
  tagIds: formFields
    .tags(TagType.Event)
    .superRefine((tagIds, ctx) => {
      if (!eventTagIdsSchema.safeParse(tagIds).success) {
        ctx.addIssue({ code: 'custom', ...tagIdsProblem(tagIds) });
      }
    })
    .meta({ label: 'agenda.form.tags' }),
  audienceId: z
    .string()
    .min(1)
    .nullable()
    .meta({ label: 'agenda.form.audience' }),
  organization: z
    .custom<EventOrganizationOption>()
    .nullable()
    .meta({ label: 'agenda.form.organization' }),
  owner: z
    .custom<EventOwnerOption>()
    .nullable()
    .meta({ label: 'agenda.form.owner' }),
  showInPrint: z
    .boolean()
    .default(true)
    .meta({ label: 'agenda.editor.showInPrint' }),
  schedule: scheduleSchema,
  rates: z
    .array(
      z.object({
        price: z
          .string()
          .refine(
            price => eventRateSchema.shape.price.safeParse(price).success,
            {
              error: 'agenda.form.errors.ratePrice',
            }
          )
          .meta({
            label: 'agenda.rates.priceLabel',
            placeholder: 'agenda.rates.pricePlaceholder',
          }),
        designation: z.string().meta({
          label: 'agenda.rates.designationLabel',
          placeholder: 'agenda.rates.designationPlaceholder',
        }),
      })
    )
    .meta({ label: 'agenda.rates.title' }),
  specialRate: z.enum(EventSpecialRate).nullable().meta({
    label: 'agenda.rates.specialRate',
    optionLabelPrefix: 'agenda.rates.special.',
  }),
  ticketingUrl: z
    .string()
    .refine(
      url => !url.trim() || ticketingUrlSchema.safeParse(url.trim()).success,
      {
        error: 'agenda.form.errors.ticketingUrl',
        params: { schemes: TICKETING_URL_SCHEMES.join(', ') },
      }
    )
    .meta({ label: 'agenda.editor.ticketingUrl' }),
  slug: z.string().meta({
    label: 'agenda.editor.social.slug',
    helperText: 'agenda.editor.social.slugHelp',
  }),
  seoTitle: z.string().meta({
    label: 'agenda.editor.social.seoTitle',
    helperText: 'agenda.editor.social.seoTitleHelp',
  }),
  seoDescription: formFields.textarea().meta({
    label: 'agenda.editor.social.seoDescription',
    helperText: 'agenda.editor.social.seoDescriptionHelp',
  }),
  socialMediaImage: formFields
    .image()
    .nullable()
    .meta({ label: 'agenda.editor.social.socialMediaImage' }),
  socialMediaTitle: z.string().meta({
    label: 'agenda.editor.social.socialMediaTitle',
    helperText: 'agenda.editor.social.socialMediaTitleHelp',
  }),
  socialMediaDescription: formFields.textarea().meta({
    label: 'agenda.editor.social.socialMediaDescription',
    helperText: 'agenda.editor.social.socialMediaDescriptionHelp',
  }),
});

export type EventFormValues = FormOutput<typeof eventSchema>;

export const CONTENT_FIELDS = [
  'name',
  'printDescription',
  'blocks',
  'images',
] as const satisfies readonly (keyof EventFormValues)[];

export const FACT_FIELDS = [
  'status',
  'organization',
  'owner',
  'place',
  'tagIds',
  'audienceId',
  'schedule',
  'rates',
  'specialRate',
  'ticketingUrl',
  'showInPrint',
  'slug',
  'seoTitle',
  'seoDescription',
  'socialMediaTitle',
  'socialMediaDescription',
  'socialMediaImage',
] as const satisfies readonly (keyof EventFormValues)[];
