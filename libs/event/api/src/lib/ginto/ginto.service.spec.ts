import { Test } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import { NamespacedCacheTestingModule } from '@wepublish/kv-ttl-cache/api/testing';
import { GintoEntryNode } from './ginto-legacy';
import { GintoClient } from './ginto.client';
import { GintoService } from './ginto.service';

const RATINGS = [
  {
    key: 'completely_wheelchair_accessible',
    iconUrl: 'https://static.ginto.guide/pictograms/a.svg',
    descriptionDE: 'Rollstuhlgängig',
  },
  {
    key: 'toilet_completely_wheelchair_accessible',
    iconUrl: 'https://static.ginto.guide/pictograms/b.svg',
    descriptionDE: 'WC rollstuhlgängig',
  },
  { key: 'walking_disability_accessible', iconUrl: null },
];

const node = (entryId: string, ...keys: string[]): GintoEntryNode => ({
  entryId,
  name: `Entry ${entryId}`,
  accessibilityInfo: { defaultRatings: keys.map(key => ({ key })) },
  publication: { linkUrl: `https://www.ginto.guide/entries/${entryId}` },
});

const setup = async ({ configured = true } = {}) => {
  const client = {
    isConfigured: vi.fn(() => configured),
    fetchEntry: vi.fn(async (id: string) =>
      id === 'missing' ? null : node(id, 'completely_wheelchair_accessible')
    ),
    searchEntries: vi.fn(async () => [node('e-1')]),
    fetchRatings: vi.fn(async () => RATINGS),
  };
  const prisma = { place: { findMany: vi.fn().mockResolvedValue([]) } };

  const module = await Test.createTestingModule({
    imports: [NamespacedCacheTestingModule.forRoot()],
    providers: [
      GintoService,
      { provide: GintoClient, useValue: client },
      { provide: PrismaClient, useValue: prisma },
    ],
  }).compile();

  return { service: module.get(GintoService), client, prisma };
};

describe('GintoService.entry', () => {
  it('resolves an entry with its legacy pictograms and caches the answer', async () => {
    const { service, client } = await setup();

    const entry = await service.entry('e-1');

    expect(entry).toEqual(
      expect.objectContaining({
        entryId: 'e-1',
        detailUrl: 'https://www.ginto.guide/entries/e-1',
        pictograms: [
          expect.objectContaining({ Id: 1, Name: 'Rollstuhlgängig' }),
        ],
      })
    );

    await service.entry('e-1');
    await service.entry('e-2');

    expect(client.fetchEntry).toHaveBeenCalledTimes(2);
    expect(client.fetchRatings).toHaveBeenCalledTimes(1);
  });

  it('is null for an unknown entry, and asks again next time', async () => {
    const { service, client } = await setup();

    expect(await service.entry('missing')).toBeNull();
    expect(await service.entry('missing')).toBeNull();
    expect(client.fetchEntry).toHaveBeenCalledTimes(2);
  });

  it('never calls Ginto when it is not configured', async () => {
    const { service, client } = await setup({ configured: false });

    expect(await service.entry('e-1')).toBeNull();
    expect(client.fetchEntry).not.toHaveBeenCalled();
  });

  it('answers null when Ginto fails, and does not cache the failure', async () => {
    const { service, client } = await setup();

    client.fetchEntry.mockRejectedValueOnce(
      new Error('Ginto answered HTTP 502.')
    );

    expect(await service.entry('e-1')).toBeNull();
    expect(await service.entry('e-1')).not.toBeNull();
  });

  it('treats ratings without a single legacy id as a failure, not as no pictograms', async () => {
    const { service, client } = await setup();

    client.fetchRatings.mockResolvedValueOnce([]);

    expect(await service.entry('e-1')).toBeNull();
    expect((await service.entry('e-1'))?.pictograms).toHaveLength(1);
  });
});

describe('GintoService.search', () => {
  it('searches Ginto and caches the answer per text', async () => {
    const { service, client } = await setup();

    expect(await service.search(' Nuithonie ')).toEqual([
      expect.objectContaining({ entryId: 'e-1', name: 'Entry e-1' }),
    ]);
    await service.search('nuithonie');

    expect(client.searchEntries).toHaveBeenCalledTimes(1);
    expect(client.searchEntries).toHaveBeenCalledWith('Nuithonie', 20);
  });

  it('answers nothing for less than two characters, or without Ginto', async () => {
    const { service, client } = await setup();

    expect(await service.search('N')).toEqual([]);
    expect(client.searchEntries).not.toHaveBeenCalled();

    const unconfigured = await setup({ configured: false });

    expect(await unconfigured.service.search('Nuithonie')).toEqual([]);
  });
});

describe('GintoService.placeIdsWithPictograms', () => {
  it('finds the linked places whose entry has any of the pictograms', async () => {
    const { service, client, prisma } = await setup();

    prisma.place.findMany.mockResolvedValue([
      { id: 'place-1', gintoEntryId: 'wheelchair' },
      { id: 'place-2', gintoEntryId: 'toilet' },
      { id: 'place-3', gintoEntryId: 'missing' },
    ]);
    client.fetchEntry.mockImplementation(async (id: string) =>
      id === 'wheelchair' ? node(id, 'completely_wheelchair_accessible')
      : id === 'toilet' ? node(id, 'toilet_completely_wheelchair_accessible')
      : null
    );

    expect(await service.placeIdsWithPictograms([2, 17])).toEqual(['place-2']);
    expect(await service.placeIdsWithPictograms([1, 2])).toEqual([
      'place-1',
      'place-2',
    ]);
    expect(prisma.place.findMany).toHaveBeenCalledWith({
      where: { gintoEntryId: { not: null } },
      select: { id: true, gintoEntryId: true },
    });
  });
});
