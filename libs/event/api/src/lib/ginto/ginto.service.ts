import { Injectable, Logger } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { NamespacedCache } from '@wepublish/kv-ttl-cache/api';
import {
  GINTO_CACHE_NAMESPACE,
  GINTO_ENTRY_TTL_SECONDS,
  GINTO_SEARCH_TTL_SECONDS,
} from './ginto-cache';
import {
  GintoEntryData,
  LegacyPictogram,
  toGintoEntry,
  toLegacyPictograms,
} from './ginto-legacy';
import { GintoClient } from './ginto.client';

const SEARCH_RESULTS = 20;
const MIN_SEARCH_LENGTH = 2;

@Injectable()
export class GintoService {
  private logger = new Logger('GintoService');

  constructor(
    private client: GintoClient,
    private kv: NamespacedCache,
    private prisma: PrismaClient
  ) {}

  async entry(entryId: string): Promise<GintoEntryData | null> {
    if (!this.client.isConfigured()) {
      return null;
    }

    try {
      return await this.kv.getOrLoadNs(
        GINTO_CACHE_NAMESPACE,
        `entry:${entryId}`,
        async () => {
          const node = await this.client.fetchEntry(entryId);

          return node ? toGintoEntry(node, await this.catalogue()) : null;
        },
        GINTO_ENTRY_TTL_SECONDS
      );
    } catch (error) {
      this.logger.error(
        `Could not load Ginto entry ${entryId}: ${
          error instanceof Error ? error.message : String(error)
        }`
      );

      return null;
    }
  }

  async search(text: string): Promise<GintoEntryData[]> {
    const query = text.trim();

    if (query.length < MIN_SEARCH_LENGTH || !this.client.isConfigured()) {
      return [];
    }

    return this.kv.getOrLoadNs(
      GINTO_CACHE_NAMESPACE,
      `search:${query.toLowerCase()}`,
      async () => {
        const [nodes, catalogue] = await Promise.all([
          this.client.searchEntries(query, SEARCH_RESULTS),
          this.catalogue(),
        ]);

        return nodes.map(node => toGintoEntry(node, catalogue));
      },
      GINTO_SEARCH_TTL_SECONDS
    );
  }

  async placeIdsWithPictograms(pictogramIds: number[]) {
    const places = await this.prisma.place.findMany({
      where: { gintoEntryId: { not: null } },
      select: { id: true, gintoEntryId: true },
    });
    const entries = await Promise.all(
      places.map(({ gintoEntryId }) => this.entry(gintoEntryId as string))
    );

    return places
      .filter((_, index) =>
        entries[index]?.pictograms.some(({ Id }) => pictogramIds.includes(Id))
      )
      .map(({ id }) => id);
  }

  private catalogue() {
    return this.kv.getOrLoadNs<LegacyPictogram[]>(
      GINTO_CACHE_NAMESPACE,
      'ratings',
      async () => {
        const pictograms = toLegacyPictograms(await this.client.fetchRatings());

        if (!pictograms.length) {
          throw new Error(
            'Ginto returned no rating with a legacy pictogram id.'
          );
        }

        return pictograms;
      },
      GINTO_ENTRY_TTL_SECONDS
    );
  }
}
