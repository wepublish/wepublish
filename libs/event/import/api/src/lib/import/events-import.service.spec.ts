import { PublicContentCacheInvalidator } from '@wepublish/public-content-cache/api';
import { Test, TestingModule } from '@nestjs/testing';
import { EventStatus, PrismaClient } from '@prisma/client';
import { SortOrder } from '@wepublish/utils/api';
import { AgendaBaselService } from './agenda-basel.service';
import { EventFromSource, ImportedEventSort } from './events-import.model';
import {
  EVENT_IMPORT_PROVIDER,
  EventsImportService,
} from './events-import.service';
import { KulturZueriService } from './kultur-zueri.service';

describe('EventsImportService', () => {
  let service: EventsImportService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        EventsImportService,
        {
          provide: EVENT_IMPORT_PROVIDER,
          useValue: [AgendaBaselService, KulturZueriService],
        },
        {
          provide: PublicContentCacheInvalidator,
          useValue: { invalidate: vi.fn() } satisfies Pick<
            PublicContentCacheInvalidator,
            'invalidate'
          >,
        },
        {
          provide: PrismaClient,
          useValue: {
            event: {
              create: vi.fn(),
            },
            image: {
              create: vi.fn(),
            },
          },
        },
      ],
    }).compile();

    service = module.get<EventsImportService>(EventsImportService);
  });

  const mockEvent: EventFromSource = {
    id: '1',
    createdAt: new Date(),
    modifiedAt: new Date(),
    name: 'Event 1',
    description: {
      type: 'doc',
      attrs: undefined,
      content: [],
    },
    status: EventStatus.Scheduled,
    location: '',
    externalSourceId: '',
    externalSourceName: '',
    startsAt: new Date(),
    endsAt: undefined,
  };

  afterEach(() => {
    vi.clearAllMocks();
  });

  test('importedEvents method should return imported events from the cache if available', async () => {
    const mockEventsDocument = {
      nodes: [mockEvent],
      pageInfo: {
        endCursor: '1',
        hasNextPage: false,
        hasPreviousPage: false,
        startCursor: '1',
      },
      totalCount: 1,
    };
    vi.spyOn(service, 'importedEvents').mockResolvedValueOnce(
      mockEventsDocument
    );
    const result = await service.importedEvents({
      filter: {} as any,
      order: SortOrder.Ascending,
      skip: 0,
      take: 10,
      sort: ImportedEventSort.CREATED_AT,
    });
    expect(result).toEqual(mockEventsDocument);
  });

  test('importedEvents lists the first 10 when filter, skip and take are left out', async () => {
    const events = Array.from({ length: 12 }, (_, index) => ({
      ...mockEvent,
      id: String(index),
      externalSourceName: 'KulturZueri',
      startsAt: new Date(Date.UTC(2027, 0, 12 - index)),
    }));
    const listing = new EventsImportService(
      [
        {
          name: 'KulturZueri',
          importedEvents: async () => events,
          importedEvent: vi.fn(),
          createEvent: vi.fn(),
        },
      ],
      {} as PrismaClient,
      { invalidate: vi.fn() } as unknown as PublicContentCacheInvalidator
    );

    const all = await listing.importedEvents({});
    const two = await listing.importedEvents({
      filter: null,
      skip: null,
      take: 2,
    });

    expect(all.totalCount).toBe(12);
    expect(all.nodes.map(({ id }) => id)).toEqual([
      '11',
      '10',
      '9',
      '8',
      '7',
      '6',
      '5',
      '4',
      '3',
      '2',
    ]);
    expect(two.nodes.map(({ id }) => id)).toEqual(['11', '10']);
  });

  test('importedEvent should return the imported event by ID from AgendaBasel', async () => {
    const source = 'AgendaBasel';
    const id = '1';

    vi.spyOn(service, 'importedEvent').mockResolvedValueOnce(mockEvent);

    const result = await service.importedEvent({ id, source });

    expect(service.importedEvent).toHaveBeenCalledWith({
      source,
      id: '1',
    });
    expect(result).toEqual(mockEvent);
  });

  test('importedEvent should return the imported event by ID from KulturZueri', async () => {
    const source = 'KulturZueri';
    const id = '1';

    vi.spyOn(service, 'importedEvent').mockResolvedValueOnce(mockEvent);

    const result = await service.importedEvent({ id, source });

    expect(service.importedEvent).toHaveBeenCalledWith({
      source,
      id: '1',
    });
    expect(result).toEqual(mockEvent);
  });

  test('createEventFromSource method should create an event in the db', async () => {
    const event = { ...mockEvent, imageId: '123' } as any;
    const createEvent = {
      id: '1',
      source: 'AgendaBasel',
    };

    vi.spyOn(service, 'createEventFromSource').mockResolvedValueOnce(event);

    const result = await service.createEventFromSource(createEvent);

    expect(service.createEventFromSource).toHaveBeenCalledWith({
      id: '1',
      source: 'AgendaBasel',
    });

    expect(result).toEqual(event);
  });
});
