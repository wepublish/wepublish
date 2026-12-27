import { BadRequestException, Injectable } from '@nestjs/common';
import {
  CreateNavigationInput,
  NavigationLinkInput,
  NavigationLinkType,
  UpdateNavigationInput,
} from './navigation.model';
import { PrismaClient } from '@prisma/client';
import { NavigationDataloaderService } from './navigation-dataloader.service';
import { PrimeDataLoader } from '@wepublish/utils/api';
import { NamespacedCache, NamespaceResets } from '@wepublish/kv-ttl-cache/api';
import {
  NAVIGATION_CACHE_NAMESPACE,
  NAVIGATION_CACHE_TTL_SECONDS,
} from './navigation-cache';

const toStoredLink = (link: NavigationLinkInput): NavigationLinkInput => {
  const type = Object.values(NavigationLinkType).find(
    known => known === link.type.toLowerCase()
  );

  if (!type) {
    throw new BadRequestException(
      `There is no link type "${link.type}". Use page, article or external.`
    );
  }

  if (type === NavigationLinkType.Page && !link.pageID) {
    throw new BadRequestException(
      `The link "${link.label}" to a page needs a pageID.`
    );
  }

  if (type === NavigationLinkType.Article && !link.articleID) {
    throw new BadRequestException(
      `The link "${link.label}" to an article needs an articleID.`
    );
  }

  return { ...link, type };
};

@Injectable()
export class NavigationService {
  constructor(
    private prisma: PrismaClient,
    private kv: NamespacedCache,
    private resets: NamespaceResets
  ) {}

  @PrimeDataLoader(NavigationDataloaderService)
  async getNavigations() {
    return this.kv.getOrLoadNs(
      NAVIGATION_CACHE_NAMESPACE,
      'all',
      () =>
        this.prisma.navigation.findMany({
          orderBy: { createdAt: 'desc' },
        }),
      NAVIGATION_CACHE_TTL_SECONDS
    );
  }

  @PrimeDataLoader(NavigationDataloaderService)
  async createNavigation(input: CreateNavigationInput) {
    const { links, ...data } = input;

    const navigation = await this.prisma.navigation.create({
      data: {
        ...data,
        links: {
          createMany: { data: links.map(toStoredLink) },
        },
      },
    });
    await this.resets.reset(NAVIGATION_CACHE_NAMESPACE);

    return navigation;
  }

  async deleteNavigationById(id: string) {
    const navigation = await this.prisma.navigation.delete({
      where: { id },
    });
    await this.resets.reset(NAVIGATION_CACHE_NAMESPACE);

    return navigation;
  }

  @PrimeDataLoader(NavigationDataloaderService)
  async updateNavigation(input: UpdateNavigationInput) {
    const { id, links, ...data } = input;

    const stored = links.map(toStoredLink);

    const [, navigation] = await this.prisma.$transaction([
      this.prisma.navigationLink.deleteMany({
        where: { navigationId: id },
      }),
      this.prisma.navigation.update({
        where: { id },
        data: {
          ...data,
          links: {
            createMany: { data: stored },
          },
        },
      }),
    ]);
    await this.resets.reset(NAVIGATION_CACHE_NAMESPACE);

    return navigation;
  }

  async getNavigationLinks(id: string) {
    return this.prisma.navigationLink.findMany({
      where: {
        navigationId: id,
      },
    });
  }
}
