import { EventScheduleType } from '@wepublish/editor/api';

import { scheduleProblemKey, scheduleProblemPath } from './schedule-problems';

describe('scheduleProblemPath', () => {
  it('puts MissingWeekDays at the day toggles', () => {
    expect(
      scheduleProblemPath('MissingWeekDays', EventScheduleType.Weekly)
    ).toEqual(['weekly', 'weekDays']);
  });

  it('puts BeyondScheduleHorizon at the end date', () => {
    expect(
      scheduleProblemPath('BeyondScheduleHorizon', EventScheduleType.Continuous)
    ).toEqual(['continuous', 'dateTo']);
  });

  it('puts problems of explicit dates under the date list', () => {
    expect(
      scheduleProblemPath('DateToBeforeDateFrom', EventScheduleType.Explicit)
    ).toEqual(['explicit']);
  });

  it('puts a malformed door time at the door time of the mode', () => {
    expect(
      scheduleProblemPath('InvalidOpeningTime', EventScheduleType.Weekly)
    ).toEqual(['weekly', 'openingTime']);
  });

  it('puts a missing range at the start date', () => {
    expect(
      scheduleProblemPath('MissingDateRange', EventScheduleType.Continuous)
    ).toEqual(['continuous', 'dateFrom']);
  });
});

describe('scheduleProblemKey', () => {
  it('names the translation of a problem', () => {
    expect(scheduleProblemKey('MissingWeekDays')).toBe(
      'agenda.schedule.problems.MissingWeekDays'
    );
  });
});
