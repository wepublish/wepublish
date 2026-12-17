import { PublicContentCacheInvalidator } from '@wepublish/public-content-cache/api';
import { Injectable } from '@nestjs/common';
import { Prisma, PrismaClient } from '@prisma/client';
import {
  getMaxTake,
  graphQLSortOrderToPrisma,
  PrimeDataLoader,
  SortOrder,
} from '@wepublish/utils/api';
import { ImageDataloaderService } from './image-dataloader.service';
import {
  ImageFilter,
  ImageListArgs,
  ImageSort,
  UpdateImageInput,
  UploadImageFromUrlInput,
  UploadImageInput,
} from './image.model';
import { ImageUploadService } from './image-upload.service';

@Injectable()
export class ImageService {
  constructor(
    private prisma: PrismaClient,
    private upload: ImageUploadService,
    private publicContentCache: PublicContentCacheInvalidator
  ) {}

  @PrimeDataLoader(ImageDataloaderService)
  async getImages(
    {
      filter,
      cursorId,
      sort = ImageSort.CreatedAt,
      order = SortOrder.Descending,
      take = 10,
      skip,
    }: ImageListArgs,
    { withoutPortraits = false } = {}
  ) {
    const orderBy = createImageOrder(sort, order);
    const where = createImageFilter(filter ?? {}, { withoutPortraits });

    const [totalCount, images] = await Promise.all([
      this.prisma.image.count({
        where,
        orderBy,
      }),
      this.prisma.image.findMany({
        where,
        skip,
        take: getMaxTake(take) + 1,
        orderBy,
        cursor: cursorId ? { id: cursorId } : undefined,
      }),
    ]);

    const nodes = images.slice(0, getMaxTake(take));
    const firstImage = nodes[0];
    const lastImage = nodes[nodes.length - 1];

    const hasPreviousPage = Boolean(skip);
    const hasNextPage = images.length > nodes.length;

    return {
      nodes,
      totalCount,
      pageInfo: {
        hasPreviousPage,
        hasNextPage,
        startCursor: firstImage?.id,
        endCursor: lastImage?.id,
      },
    };
  }

  @PrimeDataLoader(ImageDataloaderService)
  async updateImage({ id, ...input }: UpdateImageInput) {
    const result = await this.prisma.image.update({
      where: {
        id,
      },
      data: {
        ...input,
      },
    });
    await this.publicContentCache.invalidate('images');

    return result;
  }

  @PrimeDataLoader(ImageDataloaderService)
  async createImage(input: UploadImageInput) {
    return this.upload.uploadImage(input);
  }

  @PrimeDataLoader(ImageDataloaderService)
  async createImageFromUrl(input: UploadImageFromUrlInput) {
    return this.upload.uploadImageFromUrl(input);
  }

  async deleteImage(id: string) {
    return this.upload.deleteImage(id);
  }

  @PrimeDataLoader(ImageDataloaderService)
  public async getImagesByTag(tag: string, { withoutPortraits = false } = {}) {
    return this.prisma.image.findMany({
      where: {
        AND: [
          { tags: { has: tag } },
          ...(withoutPortraits ? [NO_PORTRAIT] : []),
        ],
      },
      orderBy: {
        createdAt: 'desc',
      },
    });
  }

  public async isPortrait(id: string) {
    return !!(await this.prisma.image.findFirst({
      where: {
        id,
        OR: [
          { users: { some: {} } },
          { Comment: { some: {} } },
          { portrait: { isNot: null } },
        ],
      },
      select: { id: true },
    }));
  }
}

const NO_PORTRAIT: Prisma.ImageWhereInput = {
  users: { none: {} },
  Comment: { none: {} },
  portrait: { is: null },
};

export const createImageOrder = (
  field: ImageSort,
  sortOrder: SortOrder
): Prisma.ImageFindManyArgs['orderBy'] => {
  switch (field) {
    case ImageSort.CreatedAt:
      return [
        { createdAt: graphQLSortOrderToPrisma(sortOrder) },
        { id: graphQLSortOrderToPrisma(sortOrder) },
      ];

    case ImageSort.ModifiedAt:
      return [
        { modifiedAt: graphQLSortOrderToPrisma(sortOrder) },
        { id: graphQLSortOrderToPrisma(sortOrder) },
      ];
  }
};

const createTitleFilter = (
  filter: Partial<ImageFilter>
): Prisma.ImageWhereInput => {
  if (filter?.title) {
    return {
      OR: [
        {
          title: {
            contains: filter.title,
            mode: 'insensitive',
          },
        },
        {
          filename: {
            contains: filter.title,
            mode: 'insensitive',
          },
        },
      ],
    };
  }

  return {};
};

const MAX_WORDS = 10;

const createTextFilter = ({
  text,
}: Partial<ImageFilter>): Prisma.ImageWhereInput => {
  const words = text?.trim().split(/\s+/).filter(Boolean) ?? [];

  return words.length ?
      {
        AND: words.slice(0, MAX_WORDS).map(word => {
          const contains = { contains: word, mode: 'insensitive' as const };
          const lower = word.toLowerCase();

          return {
            OR: [
              { title: contains },
              { filename: contains },
              { description: contains },
              { source: contains },
              {
                tags: {
                  hasSome: [
                    ...new Set([
                      word,
                      lower,
                      lower.charAt(0).toUpperCase() + lower.slice(1),
                      word.toUpperCase(),
                    ]),
                  ],
                },
              },
            ],
          };
        }),
      }
    : {};
};

const createTagsFilter = (
  filter: Partial<ImageFilter>
): Prisma.ImageWhereInput => {
  if (filter?.tags?.length) {
    return {
      tags: {
        hasSome: filter.tags,
      },
    };
  }

  return {};
};

export const createImageFilter = (
  filter: Partial<ImageFilter>,
  { withoutPortraits = false } = {}
): Prisma.ImageWhereInput => ({
  AND: [
    createTitleFilter(filter),
    createTextFilter(filter),
    createTagsFilter(filter),
    ...(withoutPortraits ? [NO_PORTRAIT] : []),
  ],
});
