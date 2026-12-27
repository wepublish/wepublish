import { Args, Int, Mutation, Query, Resolver } from '@nestjs/graphql';
import {
  ImportedEventFilter,
  PaginatedEventsFromSources,
  EventFromSource,
  SingleEventFilter,
  ImportEventArgs,
  ImportedEventSort,
} from './events-import.model';
import { EventsImportService } from './events-import.service';
import { SortOrder } from '@wepublish/utils/api';
import { CanCreateEvent, CanGetImportedEvents } from '@wepublish/permissions';
import { Permissions } from '@wepublish/permissions/api';

@Resolver()
export class EventsImportResolver {
  constructor(private events: EventsImportService) {}

  @Permissions(CanGetImportedEvents)
  @Query(returns => PaginatedEventsFromSources, {
    name: 'importedEvents',
    description:
      'Events of the external agendas (eventProviders) that can be taken over into this site with importEvent, earliest start first. importedEventsIds lists the ids already taken over.',
  })
  importedEvents(
    @Args('filter', {
      nullable: true,
      description: 'Left out: the events of all agendas.',
    })
    filter: ImportedEventFilter,
    @Args('order', {
      nullable: true,
      type: () => Int,
      description: 'Not used: always earliest start first.',
    })
    order: SortOrder,
    @Args('skip', {
      nullable: true,
      type: () => Int,
      description: 'How many to skip, for the next page. Left out: 0.',
    })
    skip: number,
    @Args('take', {
      nullable: true,
      type: () => Int,
      description: 'How many. Left out: 10.',
    })
    take: number,
    @Args('sort', {
      nullable: true,
      type: () => ImportedEventSort,
      description: 'Not used: always by start.',
    })
    sort: ImportedEventSort
  ) {
    return this.events.importedEvents({ filter, order, skip, take, sort });
  }

  @Permissions(CanGetImportedEvents)
  @Query(returns => EventFromSource, {
    description:
      'One event of importedEvents in full, by its id and its agenda (source).',
  })
  importedEvent(
    @Args('filter', { description: 'id and agenda of the event.' })
    filter: SingleEventFilter
  ) {
    return this.events.importedEvent(filter);
  }

  @Permissions(CanGetImportedEvents)
  @Query(returns => [String], {
    description:
      'The ids (externalSourceId) of the agenda events that were already taken over with importEvent.',
  })
  importedEventsIds() {
    return this.events.importedEventsIds();
  }

  @Permissions(CanGetImportedEvents)
  @Query(returns => [String], {
    description:
      'The external agendas whose events importedEvents lists: KulturZueri is the culture agenda of Zurich (kulturzueri.ch), AgendaBasel the one of Basel (agendabasel.ch).',
  })
  eventProviders() {
    return this.events.getProviders();
  }

  @Permissions(CanCreateEvent)
  @Mutation(returns => String, {
    description:
      'Takes one event of importedEvents over into this site as a new event, its image into the image library. Returns the id of the new event.',
  })
  importEvent(@Args() filter: ImportEventArgs) {
    return this.events.createEventFromSource(filter);
  }
}
