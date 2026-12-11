import { Injectable, Optional } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { tool, UserToolRegistry } from '@puckeditor/cloud-client';
import { ImageUploadService, MediaAdapter } from '@wepublish/image/api';
import { CanCreateImage } from '@wepublish/permissions';
import {
  hasPermission,
  PermissionBearer,
  permissionsOf,
} from '@wepublish/permissions/api';
import { z } from 'zod/v4';

import { DownloadedImage, downloadImage } from './puck-ai-image-url';

type ImageRow = {
  id: string;
  title: string | null;
  description: string | null;
  width: number;
  height: number;
};

const MAX_RESULTS = 20;

@Injectable()
export class PuckAiToolsService {
  constructor(
    private prisma: PrismaClient,
    private mediaAdapter: MediaAdapter,
    private uploads: ImageUploadService,
    @Optional()
    private download: (url: string) => Promise<DownloadedImage> = downloadImage
  ) {}

  toolsFor(session: PermissionBearer | null | undefined): UserToolRegistry {
    const tools: UserToolRegistry = {
      searchImages: tool({
        description:
          'Searches the image library by title, filename or description and returns matching images with the id to use in an image datasource. Without a query it returns the newest images.',
        inputSchema: z.object({
          query: z.string().optional().describe('Words to look for'),
          take: z
            .number()
            .int()
            .min(1)
            .max(MAX_RESULTS)
            .optional()
            .describe('How many images to return'),
        }),
        execute: async ({ query, take }) => {
          const images = await this.prisma.image.findMany({
            where:
              query ?
                {
                  OR: ['title', 'filename', 'description'].map(field => ({
                    [field]: { contains: query, mode: 'insensitive' },
                  })),
                }
              : {},
            orderBy: { createdAt: 'desc' },
            take: take ?? 10,
          });

          return Promise.all(images.map(image => this.describe(image)));
        },
      }),
    };

    if (hasPermission(CanCreateImage, permissionsOf(session))) {
      tools['uploadImageFromUrl'] = tool({
        description:
          'Downloads an image from a public http(s) URL into the image library and returns its id, to use in an image datasource. Give it a title and, when known, a description, source and license.',
        inputSchema: z.object({
          url: z.url().describe('Public address of the image'),
          title: z.string().optional(),
          description: z.string().optional(),
          source: z.string().optional().describe('Where the image comes from'),
          license: z.string().optional(),
        }),
        execute: async ({ url, ...details }) => {
          const download = await this.download(url);
          const image = await this.uploads.uploadImageFromArrayBuffer(
            download,
            { ...details, tags: [], focalPointX: 0.5, focalPointY: 0.5 }
          );

          return this.describe(image);
        },
      });
    }

    return tools;
  }

  private async describe(image: ImageRow) {
    return {
      id: image.id,
      title: image.title,
      description: image.description,
      width: image.width,
      height: image.height,
      url: await this.mediaAdapter.getImageURL(image as never),
    };
  }
}
