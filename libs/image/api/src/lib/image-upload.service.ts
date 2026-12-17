import { PublicContentCacheInvalidator } from '@wepublish/public-content-cache/api';
import { Injectable } from '@nestjs/common';
import { MediaAdapter } from './media-adapter';
import { Prisma, PrismaClient } from '@prisma/client';
import { fetchPublicImage } from './image-fetcher/fetch-public-image';
import { UploadImageFromUrlInput, UploadImageInput } from './image.model';
import { ImageDataloaderService } from './image-dataloader.service';
import { Image } from '@prisma/client';
import { PrimeDataLoader } from '@wepublish/utils/api';

export type UploadImage = Pick<
  Image,
  | 'id'
  | 'filename'
  | 'fileSize'
  | 'extension'
  | 'mimeType'
  | 'format'
  | 'width'
  | 'height'
>;

@Injectable()
export class ImageUploadService {
  constructor(
    private prisma: PrismaClient,
    private mediaAdapter: MediaAdapter,
    private publicContentCache: PublicContentCacheInvalidator
  ) {}

  @PrimeDataLoader(ImageDataloaderService)
  async uploadImage(
    { file, ...input }: UploadImageInput,
    { portrait = false }: { portrait?: boolean } = {}
  ): Promise<Image> {
    return this.createImage(await this.mediaAdapter.uploadImage(file), {
      ...input,
      ...(portrait && { portrait: { create: {} } }),
    });
  }

  @PrimeDataLoader(ImageDataloaderService)
  async uploadImageFromUrl({
    url,
    ...input
  }: UploadImageFromUrlInput): Promise<Image> {
    const file = await fetchPublicImage(url);

    return this.createImage(
      await this.mediaAdapter.uploadImageFromArrayBuffer(Promise.resolve(file)),
      input
    );
  }

  private async createImage(
    { id, ...image }: UploadImage,
    input: Omit<Prisma.ImageCreateInput, keyof UploadImage> & {
      filename?: string | null;
    }
  ) {
    const created = await this.prisma.image.create({
      data: {
        id,
        ...input,
        ...image,
        filename: input.filename ?? image.filename,
      },
    });
    await this.publicContentCache.invalidateDraft('images');

    return created;
  }

  async replaceImage(
    imageId: string,
    uploadImageInput: UploadImageInput,
    { profileImage = false }: { profileImage?: boolean } = {}
  ): Promise<Image> {
    const {
      file,
      filename,
      title,
      description,
      tags,
      source,
      link,
      license,
      focalPointX,
      focalPointY,
    } = uploadImageInput;
    const { id, ...image } = await this.mediaAdapter.uploadImage(file);

    const result = await this.prisma.image.update({
      where: {
        id: imageId,
      },
      data: {
        id,
        ...image,
        filename: filename ?? image.filename,
        title,
        description,
        tags,
        source,
        link,
        license,
        focalPointX,
        focalPointY,
      },
    });
    await this.forgetImages(profileImage);

    if (id !== imageId) {
      await this.mediaAdapter.deleteImage(imageId);
    }

    return result;
  }

  async deleteImage(
    imageId: string,
    { profileImage = false }: { profileImage?: boolean } = {}
  ) {
    await this.mediaAdapter.deleteImage(imageId);
    await this.prisma.image.delete({ where: { id: imageId } });
    await this.forgetImages(profileImage);

    return imageId;
  }

  private forgetImages(profileImage: boolean) {
    return profileImage ?
        this.publicContentCache.invalidateDraft('images')
      : this.publicContentCache.invalidate('images');
  }
}
