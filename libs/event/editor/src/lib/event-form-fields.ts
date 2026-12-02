import { Blocks, Name } from './event-editor/event-content-fields';
import { ClearableOrganization } from './facts/event-organization-field';
import { Picker } from './facts/event-owner-field';
import { Place } from './facts/event-place-field';
import { Images } from './images/event-images-field';
import {
  ExplicitDates,
  WeekDaysToggles,
} from './schedule/event-schedule-field';

export const eventFormFields = {
  name: { component: Name },
  blocks: { component: Blocks },
  images: { component: Images },
  place: { component: Place },
  organization: { component: ClearableOrganization },
  owner: { component: Picker },
  'schedule.weekly.weekDays': { component: WeekDaysToggles },
  'schedule.explicit': { component: ExplicitDates },
};
