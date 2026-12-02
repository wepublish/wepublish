import { EventScheduleType } from '@wepublish/editor/api';

import { SchedulePreviewProblem } from './occurrence-preview';

const SPAN_FIELD_OF: Partial<Record<SchedulePreviewProblem, string>> = {
  MissingWeekDays: 'weekDays',
  InvalidWeekDays: 'weekDays',
  InvalidOpeningTime: 'openingTime',
  DateToBeforeDateFrom: 'dateTo',
  BeyondScheduleHorizon: 'dateTo',
};

export const scheduleProblemPath = (
  problem: SchedulePreviewProblem,
  scheduleType: EventScheduleType
): string[] => {
  switch (scheduleType) {
    case EventScheduleType.Explicit:
      return ['explicit'];
    case EventScheduleType.Weekly:
      return ['weekly', SPAN_FIELD_OF[problem] ?? 'dateFrom'];
    default:
      return ['continuous', SPAN_FIELD_OF[problem] ?? 'dateFrom'];
  }
};

export const scheduleProblemKey = (problem: SchedulePreviewProblem) =>
  `agenda.schedule.problems.${problem}`;
