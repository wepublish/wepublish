import {
  EventScheduleType,
  EventStatus,
  FullEventDetailFragment,
  FullEventFragment,
} from '@wepublish/website/api';
import { mockImage } from './image';
import { mockTag } from './tag';
import { mockRichText } from './richtext';
import { faker } from './faker';
import { definedOnly } from './overrides';
import { mockRichTextBlock } from './block-content';

export const mockEvent = ({
  image = mockImage(),
  tags = [mockTag(), mockTag({ main: true })],
  description = mockRichText(),
  ...overrides
}: Partial<FullEventFragment> = {}): FullEventFragment => ({
  __typename: 'Event',
  id: faker.string.nanoid(),
  slug: 'cool-concert',
  name: 'Cool concert',
  status: EventStatus.Confirmed,
  scheduleType: EventScheduleType.Continuous,
  location: 'Basel',
  startsAt: '2023-01-01T00:00:00.000Z',
  endsAt: '2023-01-02T00:00:00.000Z',
  url: 'https://example.com/event/cool-concert',
  image,
  tags,
  description,
  ...definedOnly(overrides),
});

export const mockEventDetail = ({
  latest = {
    __typename: 'EventRevision',
    id: faker.string.nanoid(),
    blocks: [mockRichTextBlock()],
  },
  ...event
}: Partial<FullEventDetailFragment> = {}): FullEventDetailFragment => ({
  ...mockEvent(event),
  latest,
});
