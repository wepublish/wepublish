import { EventStatus } from '@prisma/client';
import { FakeDragonfly } from '@wepublish/dragonfly/api/testing';
import {
  createNamespacedCacheTesting,
  type NamespacedCacheTesting,
} from '@wepublish/kv-ttl-cache/api/testing';
import { EVENTS_IMPORT_SHARED_NAMESPACES } from '../../index';
import { AgendaBaselService } from './agenda-basel.service';
import { EventFromSource } from './events-import.model';
import { KulturZueriService } from './kultur-zueri.service';
import { KulturagendaParser } from './kulturagenda-parser';

const feed = (source: string): EventFromSource[] =>
  Array.from({ length: 200 }, (_, index) => ({
    id: `${source}-${index}`,
    createdAt: new Date('2026-01-01T00:00:00Z'),
    modifiedAt: new Date('2026-01-01T00:00:00Z'),
    name: `Event ${index}`,
    lead: 'x'.repeat(2000),
    description: {
      type: 'doc',
      attrs: undefined,
      content: [],
    },
    status: EventStatus.Scheduled,
    externalSourceId: `${source}-${index}`,
    externalSourceName: source,
    startsAt: new Date('2026-02-01T10:00:00Z'),
    endsAt: undefined,
  }));

describe('event import cache', () => {
  let connection: FakeDragonfly;
  let replicas: NamespacedCacheTesting[];

  beforeEach(async () => {
    connection = new FakeDragonfly();
    replicas = await Promise.all(
      [1, 2].map(() =>
        createNamespacedCacheTesting({
          connection,
          sharedNamespaces: EVENTS_IMPORT_SHARED_NAMESPACES,
        })
      )
    );
  });

  afterEach(async () => {
    await Promise.all(replicas.map(replica => replica.close()));
  });

  it('shares the imported events through Dragonfly', () => {
    expect(EVENTS_IMPORT_SHARED_NAMESPACES).toEqual(['events-import']);
  });

  it.each([
    ['AgendaBasel', AgendaBaselService],
    ['KulturZueri', KulturZueriService],
  ] as const)(
    'parses the %s feed once for all replicas',
    async (source, Service) => {
      const fetchAndParseKulturagenda = vi
        .fn()
        .mockImplementation(async () => feed(source));
      const parser = {
        fetchAndParseKulturagenda,
      } as unknown as KulturagendaParser;
      const [first, second] = replicas.map(
        replica =>
          new Service(
            replica.cache,
            {} as never,
            {} as never,
            {} as never,
            parser
          )
      );

      const loaded = await first.importedEvents();
      const shared = await second.importedEvents();

      expect(fetchAndParseKulturagenda).toHaveBeenCalledTimes(1);
      expect(shared).toEqual(loaded);
      expect(shared).toHaveLength(200);
      expect(shared[0].startsAt).toBeInstanceOf(Date);
      await expect(
        second.importedEvent({ id: `${source}-7` })
      ).resolves.toMatchObject({ name: 'Event 7' });
    }
  );

  describe('a feed that fails', () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    it.each([
      ['AgendaBasel', AgendaBaselService],
      ['KulturZueri', KulturZueriService],
    ] as const)(
      'is loaded again only 5 minutes later, by any replica: %s',
      async (source, Service) => {
        vi.useFakeTimers({ toFake: ['Date'] });
        const fetchAndParseKulturagenda = vi
          .fn()
          .mockRejectedValue(
            new Error('Unable to get any data from the provided xml.')
          );
        const parser = {
          fetchAndParseKulturagenda,
        } as unknown as KulturagendaParser;
        const [first, second] = replicas.map(
          replica =>
            new Service(
              replica.cache,
              {} as never,
              {} as never,
              {} as never,
              parser
            )
        );

        await expect(first.importedEvents()).rejects.toThrow(
          /Unable to get any data.*5 minutes after it failed/
        );
        await expect(second.importedEvents()).rejects.toThrow(
          /Unable to get any data.*5 minutes after it failed/
        );
        await expect(
          first.importedEvent({ id: `${source}-7` })
        ).rejects.toThrow(/5 minutes after it failed/);
        expect(fetchAndParseKulturagenda).toHaveBeenCalledTimes(1);

        vi.setSystemTime(Date.now() + 4 * 60 * 1000);
        await expect(second.importedEvents()).rejects.toThrow();
        expect(fetchAndParseKulturagenda).toHaveBeenCalledTimes(1);

        vi.setSystemTime(Date.now() + 61 * 1000);
        fetchAndParseKulturagenda.mockImplementation(async () => feed(source));

        await expect(second.importedEvents()).resolves.toHaveLength(200);
        expect(fetchAndParseKulturagenda).toHaveBeenCalledTimes(2);
      }
    );
  });
});
