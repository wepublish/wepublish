import {
  ArgsType,
  Field,
  InputType,
  Int,
  ObjectType,
  PartialType,
  PickType,
  registerEnumType,
} from '@nestjs/graphql';
import { EventStatus } from '@prisma/client';
import { Image } from '@wepublish/image/api';
import type { RichtextJSONDocument } from '@wepublish/richtext';
import { GraphQLRichText } from '@wepublish/richtext/api';
import {
  CURSOR_ID_DESCRIPTION,
  PaginatedType,
  SortOrder,
  TAKE_DESCRIPTION,
} from '@wepublish/utils/api';

export enum EventSort {
  CreatedAt = 'CreatedAt',
  ModifiedAt = 'ModifiedAt',
  StartsAt = 'StartsAt',
  EndsAt = 'EndsAt',
}

registerEnumType(SortOrder, {
  name: 'SortOrder',
});

registerEnumType(EventSort, {
  name: 'EventSort',
});

export const EVENT_STATUS_VALUES = {
  Cancelled: { description: 'Does not take place; still comes up in lists.' },
  Rescheduled: { description: 'Moved to the new date that is in startsAt.' },
  Postponed: { description: 'Moved, the new date is not known yet.' },
  Scheduled: { description: 'Takes place as planned.' },
};

registerEnumType(EventStatus, {
  name: 'EventStatus',
  valuesMap: EVENT_STATUS_VALUES,
});

@ObjectType()
export class Event {
  @Field()
  id!: string;

  @Field()
  createdAt!: Date;

  @Field()
  modifiedAt!: Date;

  @Field()
  startsAt!: Date;

  @Field({ nullable: true })
  endsAt?: Date;

  @Field()
  name!: string;

  @Field({ nullable: true })
  lead?: string;

  @Field({ nullable: true })
  location?: string;

  @Field(type => GraphQLRichText, { nullable: true })
  description?: RichtextJSONDocument;

  @Field(type => EventStatus)
  status!: EventStatus;

  @Field({ nullable: true })
  imageId?: string;

  @Field(type => Image, { nullable: true })
  image?: Image;

  @Field({
    nullable: true,
    description: 'Id at the website the event was imported from.',
  })
  externalSourceId?: string;

  @Field({ nullable: true })
  externalSourceName?: string;

  @Field()
  url!: string;
}

@ObjectType()
export class PaginatedEvents extends PaginatedType(Event) {}

@InputType()
export class EventFilter {
  @Field({
    nullable: true,
    description: 'true: still running or in the future. false does nothing.',
  })
  upcomingOnly?: boolean;

  @Field({
    nullable: true,
    description: 'Starts or ends at or after this time.',
  })
  from?: Date;

  @Field({
    nullable: true,
    description: 'Starts or ends at or before this time.',
  })
  to?: Date;

  @Field(type => [String], {
    nullable: true,
    description: 'Tag ids; matches events with any of them.',
  })
  tags?: string[];

  @Field({ nullable: true, description: 'Part of the name, case-insensitive.' })
  name?: string;

  @Field({
    nullable: true,
    description: 'Part of the location, case-insensitive.',
  })
  location?: string;
}

@ArgsType()
export class EventListArgs {
  @Field(type => EventFilter, { nullable: true })
  filter?: EventFilter;

  @Field(type => EventSort, {
    nullable: true,
    defaultValue: EventSort.StartsAt,
  })
  sort?: EventSort;

  @Field(type => SortOrder, {
    nullable: true,
    defaultValue: SortOrder.Ascending,
    description:
      'Ascending by default: past events come first, unless upcomingOnly or from leaves them out.',
  })
  order?: SortOrder;

  @Field(type => Int, {
    nullable: true,
    defaultValue: 10,
    description: TAKE_DESCRIPTION,
  })
  take?: number;

  @Field(type => Int, { nullable: true, defaultValue: 0 })
  skip?: number;

  @Field({ nullable: true, description: CURSOR_ID_DESCRIPTION })
  cursorId?: string;
}

@ArgsType()
export class CreateEventInput extends PickType(
  Event,
  [
    'name',
    'lead',
    'description',
    'location',
    'imageId',
    'startsAt',
    'endsAt',
  ] as const,
  ArgsType
) {
  @Field(type => [String], { nullable: true })
  tagIds?: string[];

  @Field(type => EventStatus, {
    defaultValue: EventStatus.Scheduled,
  })
  status?: EventStatus;
}

@ArgsType()
export class UpdateEventInput extends PartialType(CreateEventInput, {
  decorator: ArgsType,
  omitDefaultValues: true,
}) {
  @Field()
  id!: string;
}
