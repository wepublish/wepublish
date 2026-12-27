import { DataLoaderService } from '@wepublish/utils/api';
import { NavigationLink, PrismaClient } from '@prisma/client';
import { Injectable, Scope } from '@nestjs/common';
import { groupBy } from 'ramda';
import { NamespacedCache } from '@wepublish/kv-ttl-cache/api';
import {
  NAVIGATION_CACHE_NAMESPACE,
  NAVIGATION_CACHE_TTL_SECONDS,
} from './navigation-cache';

@Injectable({
  scope: Scope.REQUEST,
})
export class NavigationLinksDataloaderService extends DataLoaderService<
  NavigationLink[]
> {
  constructor(
    private prisma: PrismaClient,
    private kv: NamespacedCache
  ) {
    super();
  }

  protected async loadByKeys(navigationIds: string[]) {
    const stored = await this.kv.getOrLoadNs(
      NAVIGATION_CACHE_NAMESPACE,
      `links:${[...navigationIds].sort().join(',')}`,
      () =>
        this.prisma.navigationLink.findMany({
          where: {
            navigationId: {
              in: navigationIds,
            },
          },
        }),
      NAVIGATION_CACHE_TTL_SECONDS
    );
    const links = groupBy(
      link => link.navigationId!,
      stored.map(link => ({ ...link, type: link.type.toLowerCase() }))
    );

    return navigationIds.map(id => links[id] ?? []);
  }
}
