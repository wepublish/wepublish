import {
  ArgsType,
  Field,
  InputType,
  ObjectType,
  OmitType,
  registerEnumType,
} from '@nestjs/graphql';
import { EventStatus } from '@prisma/client';
import { Event, EVENT_STATUS_VALUES } from '@wepublish/event/api';
import { PaginatedType } from '@wepublish/utils/api';

export enum ImportedEventSort {
  STARTS_AT = 'STARTS_AT',
  ENDS_AT = 'ENDS_AT',
  CREATED_AT = 'CREATED_AT',
  MODIFIED_AT = 'MODIFIED_AT',
}

registerEnumType(ImportedEventSort, {
  name: 'ImportedEventSort',
  valuesMap: {
    STARTS_AT: { description: 'Not used: always by start.' },
    ENDS_AT: { description: 'Not used: always by start.' },
    CREATED_AT: { description: 'Not used: always by start.' },
    MODIFIED_AT: { description: 'Not used: always by start.' },
  },
});

registerEnumType(EventStatus, {
  name: 'EventStatus',
  valuesMap: EVENT_STATUS_VALUES,
});

@ObjectType()
export class EventFromSource extends OmitType(Event, [
  'imageId',
  'image',
  'url',
] as const) {
  @Field({ nullable: true })
  imageUrl?: string;
}

@ObjectType()
export class PaginatedEventsFromSources extends PaginatedType(
  EventFromSource
) {}

@InputType()
export class ImportedEventFilter {
  @Field({ nullable: true, description: 'Part of the name, case-insensitive.' })
  name?: string;

  @Field({
    nullable: true,
    description: 'Starts after this time, e.g. 2027-01-01T00:00:00+01:00.',
  })
  from?: string;

  @Field({
    nullable: true,
    description:
      'Ends before this time, e.g. 2027-01-31T23:59:59+01:00. Events without an end are left out.',
  })
  to?: string;

  @Field(type => [String], {
    nullable: 'itemsAndList',
    description:
      'Only events of these agendas, names from eventProviders, e.g. ["KulturZueri"].',
  })
  providers?: string[];

  @Field({
    nullable: true,
    description: 'Part of the address, case-insensitive.',
  })
  location?: string;
}

@InputType()
export class SingleEventFilter {
  @Field({ description: 'id of the event in importedEvents.' })
  id!: string;

  @Field({
    description: 'Its agenda: externalSourceName, e.g. KulturZueri.',
  })
  source!: string;
}

@ArgsType()
export class ImportEventArgs {
  @Field({ description: 'id of the event in importedEvents.' })
  id!: string;

  @Field({
    description: 'Its agenda: externalSourceName, e.g. KulturZueri.',
  })
  source!: string;
}
