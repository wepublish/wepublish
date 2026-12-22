import {
  BadRequestException,
  Controller,
  Delete,
  Get,
  Param,
  ParseFilePipe,
  Post,
  Query,
  Res,
  Req,
  UploadedFile,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileFieldsInterceptor, FileInterceptor } from '@nestjs/platform-node';
import {
  MediaTenants,
  SupportedImagesValidator,
  SupportedDocumentsValidator,
  SupportedAudiosValidator,
  SupportedVideosValidator,
  getExtensionForMimeType,
  getExtensionForAudioMimeType,
  getExtensionForVideoMimeType,
  JwtAuthGuard,
  MISSING_LINK_TTL,
} from '@wepublish/media/api';
import {
  getTransformationKey,
  removeSignatureFromTransformations,
  TransformationsDto,
} from '@wepublish/media-transform-guard';
import type { NodeRequest, NodeResponse } from '@nestjs/platform-node';
import 'multer';
import { assertRemoteFileIsAccessible } from './assertRemoteFileIsAccessible';

const HTTP_CODE_FOUND = 301;
const HTTP_CODE_NOT_FOUND = 307;

/** Sanitize user-provided IDs to prevent path traversal */
const sanitizeId = (id: string): string => id.replace(/[^a-zA-Z0-9_-]/g, '');

const withoutTenant = (req: NodeRequest, tenant: string) =>
  (req.url ?? '').slice(tenant.length + 1);

const VIDEO_MAX_BYTES =
  (() => {
    const mb = parseInt(process.env['VIDEO_MAX_UPLOAD_MB'] ?? '', 10);
    return isNaN(mb) || mb <= 0 ? 500 : mb;
  })() *
  1000 *
  1000;

const AUDIO_MAX_BYTES =
  (() => {
    const mb = parseInt(process.env['AUDIO_MAX_UPLOAD_MB'] ?? '', 10);
    return isNaN(mb) || mb <= 0 ? 200 : mb;
  })() *
  1000 *
  1000;

@Controller({
  path: ':tenant',
  version: '1',
})
export class AppController {
  private readonly publicHostChecks = new Map<string, Promise<boolean>>();

  constructor(private tenants: MediaTenants) {}

  private async checkPublicHost(publicHost: string, url: string) {
    let check = this.publicHostChecks.get(publicHost);
    if (!check) {
      check = assertRemoteFileIsAccessible(url).catch(error => {
        this.publicHostChecks.delete(publicHost);
        throw error;
      });
      this.publicHostChecks.set(publicHost, check);
    }

    await check;
  }

  private setProductionCacheHeaders(res: NodeResponse) {
    if (process.env['NODE_ENV'] === 'production') {
      // max-age = 12hours, immutable, stale-if-error = 7days, stale-while-revalidate = 1day
      res.setHeader(
        'Cache-Control',
        `public, max-age=43200, immutable, stale-if-error=604800, stale-while-revalidate=86400`
      );
    }
  }

  @Get('/health')
  async healthCheck(@Res() res: NodeResponse, @Param('tenant') tenant: string) {
    this.tenants.get(tenant);
    res.status(200).send({ status: 'ok' });
  }

  @UseGuards(JwtAuthGuard)
  @Post()
  @UseInterceptors(FileInterceptor('file'))
  async uploadImage(
    @Res() res: NodeResponse,
    @Param('tenant') tenant: string,
    @Query('imageId') imageId: string,
    @UploadedFile(
      new ParseFilePipe({
        fileIsRequired: true,
        validators: [new SupportedImagesValidator()],
      })
    )
    uploadedFile: Express.Multer.File
  ) {
    const { media } = this.tenants.get(tenant);
    const metadata = await media.saveImage(imageId, uploadedFile.buffer);

    res.status(201).send({
      id: imageId,
      filename: `${imageId}`,
      fileSize: metadata.size,
      mimeType: `image/${metadata.format}`,
      format: metadata.format,
      extension: `.${metadata.format}`,
      width: metadata.width,
      height: metadata.height,
    });
  }

  @Get(':imageId')
  async transformImage(
    @Res() res: NodeResponse,
    @Param('tenant') tenant: string,
    @Req() req: NodeRequest,
    @Param('imageId') imageId: string,
    @Query() transformations: TransformationsDto
  ) {
    const { media, links, publicHost, fallbackUrl } = this.tenants.get(tenant);
    const variant = getTransformationKey(
      removeSignatureFromTransformations(transformations)
    );

    // Check if image is cached
    const uriFromCache = await links.get(imageId, variant);

    if (uriFromCache) {
      if (!uriFromCache.exists && fallbackUrl) {
        res.setHeader('Cache-Control', `public, max-age=600`);
        res.redirect(
          HTTP_CODE_FOUND,
          `${fallbackUrl}${withoutTenant(req, tenant)}`
        );
        return;
      }
      let httpCode = HTTP_CODE_FOUND;
      if (!uriFromCache.exists) {
        res.setHeader('Cache-Control', `public, max-age=600`);
        httpCode = HTTP_CODE_NOT_FOUND;
      } else {
        this.setProductionCacheHeaders(res);
      }
      res.redirect(httpCode, `${publicHost}/${uriFromCache.uri}`);
      return;
    }

    if (fallbackUrl && !(await media.hasImage(imageId))) {
      res.setHeader('Cache-Control', `public, max-age=600`);
      res.redirect(
        HTTP_CODE_FOUND,
        `${fallbackUrl}${withoutTenant(req, tenant)}`
      );
      return;
    }

    const rejection = await links.rejection(imageId, variant);
    if (rejection) {
      throw new BadRequestException(rejection);
    }

    const { uri, exists } = await media
      .getImageUri(imageId, transformations)
      .catch(async error => {
        if (error instanceof BadRequestException) {
          await links.reject(imageId, variant, error.message);
        }
        throw error;
      });

    const url = `${publicHost}/${uri}`;

    await this.checkPublicHost(publicHost, url);

    if (!exists) {
      res.setHeader('Cache-Control', `public, max-age=600`);
      res.redirect(HTTP_CODE_NOT_FOUND, url);
      if (!fallbackUrl) {
        await links.set(
          imageId,
          variant,
          { uri, exists: false },
          MISSING_LINK_TTL
        );
      }
      return;
    }

    this.setProductionCacheHeaders(res);
    res.redirect(HTTP_CODE_FOUND, url);
  }

  @UseGuards(JwtAuthGuard)
  @Delete(':imageId')
  async deleteImage(
    @Res() res: NodeResponse,
    @Param('tenant') tenant: string,
    @Param('imageId') imageId: string
  ) {
    const { media, links } = this.tenants.get(tenant);
    await media.deleteImage(imageId);
    await links.forget(imageId);

    return res.sendStatus(204);
  }

  @UseGuards(JwtAuthGuard)
  @Post('video')
  @UseInterceptors(
    FileFieldsInterceptor(
      [
        { name: 'file', maxCount: 1 },
        { name: 'poster', maxCount: 1 },
      ],
      { limits: { fileSize: VIDEO_MAX_BYTES } }
    )
  )
  async uploadVideo(
    @Res() res: NodeResponse,
    @Param('tenant') tenant: string,
    @Query('videoId') videoId: string,
    @UploadedFiles()
    files: {
      file?: Express.Multer.File[];
      poster?: Express.Multer.File[];
    }
  ) {
    const { media } = this.tenants.get(tenant);
    const uploadedFile = files.file?.[0];

    if (!uploadedFile) {
      throw new BadRequestException('A video file is required.');
    }

    if (!(await new SupportedVideosValidator().isValid(uploadedFile))) {
      throw new BadRequestException(
        new SupportedVideosValidator().buildErrorMessage(uploadedFile)
      );
    }

    const safeVideoId = sanitizeId(videoId);
    const { size } = await media.saveVideo(
      safeVideoId,
      uploadedFile.buffer,
      uploadedFile.mimetype,
      uploadedFile.originalname
    );

    const poster = files.poster?.[0];

    if (poster) {
      await media.saveVideoPoster(safeVideoId, poster.buffer);
    }

    res.status(201).send({
      id: safeVideoId,
      filename: uploadedFile.originalname,
      fileSize: size,
      mimeType: uploadedFile.mimetype,
      extension: getExtensionForVideoMimeType(uploadedFile.mimetype),
      hasPoster: Boolean(poster),
    });
  }

  @UseGuards(JwtAuthGuard)
  @Delete('video/:videoId')
  async deleteVideo(
    @Res() res: NodeResponse,
    @Param('tenant') tenant: string,
    @Param('videoId') videoId: string
  ) {
    const { media, links } = this.tenants.get(tenant);
    await media.deleteVideo(sanitizeId(videoId));
    await links.forget(`video:${sanitizeId(videoId)}`);

    return res.sendStatus(204);
  }

  @UseGuards(JwtAuthGuard)
  @Post('audio')
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: AUDIO_MAX_BYTES } })
  )
  async uploadAudio(
    @Res() res: NodeResponse,
    @Param('tenant') tenant: string,
    @Query('audioId') audioId: string,
    @UploadedFile(
      new ParseFilePipe({
        fileIsRequired: true,
        validators: [new SupportedAudiosValidator()],
      })
    )
    uploadedFile: Express.Multer.File
  ) {
    const { media } = this.tenants.get(tenant);
    const safeAudioId = sanitizeId(audioId);
    const { size } = await media.saveAudio(
      safeAudioId,
      uploadedFile.buffer,
      uploadedFile.mimetype,
      uploadedFile.originalname
    );

    res.status(201).send({
      id: safeAudioId,
      filename: uploadedFile.originalname,
      fileSize: size,
      mimeType: uploadedFile.mimetype,
      extension: getExtensionForAudioMimeType(uploadedFile.mimetype),
    });
  }

  @UseGuards(JwtAuthGuard)
  @Delete('audio/:audioId')
  async deleteAudio(
    @Res() res: NodeResponse,
    @Param('tenant') tenant: string,
    @Param('audioId') audioId: string
  ) {
    const { media, links } = this.tenants.get(tenant);
    await media.deleteAudio(sanitizeId(audioId));
    await links.forget(`audio:${sanitizeId(audioId)}`);

    return res.sendStatus(204);
  }

  @UseGuards(JwtAuthGuard)
  @Post('document')
  @UseInterceptors(FileInterceptor('file'))
  async uploadDocument(
    @Res() res: NodeResponse,
    @Param('tenant') tenant: string,
    @Query('documentId') documentId: string,
    @UploadedFile(
      new ParseFilePipe({
        fileIsRequired: true,
        validators: [new SupportedDocumentsValidator()],
      })
    )
    uploadedFile: Express.Multer.File
  ) {
    const { media } = this.tenants.get(tenant);
    const safeDocumentId = sanitizeId(documentId);
    const { size } = await media.saveDocument(
      safeDocumentId,
      uploadedFile.buffer,
      uploadedFile.mimetype,
      uploadedFile.originalname
    );

    res.status(201).send({
      id: safeDocumentId,
      filename: uploadedFile.originalname,
      fileSize: size,
      mimeType: uploadedFile.mimetype,
      extension: getExtensionForMimeType(uploadedFile.mimetype),
    });
  }

  @Get('document/:documentId/thumbnail')
  async getDocumentThumbnail(
    @Res() res: NodeResponse,
    @Param('tenant') tenant: string,
    @Req() req: NodeRequest,
    @Param('documentId') documentId: string
  ) {
    const { media, links, publicHost, fallbackUrl } = this.tenants.get(tenant);
    const safeId = sanitizeId(documentId);
    const cacheKey = `document:${safeId}`;
    const variant = 'thumbnail';

    const uriFromCache = await links.get(cacheKey, variant);

    if (uriFromCache) {
      if (!uriFromCache.exists && fallbackUrl) {
        res.setHeader('Cache-Control', `public, max-age=600`);
        res.redirect(
          HTTP_CODE_FOUND,
          `${fallbackUrl}${withoutTenant(req, tenant)}`
        );
        return;
      }
      let httpCode = HTTP_CODE_FOUND;
      if (!uriFromCache.exists) {
        res.setHeader('Cache-Control', `public, max-age=600`);
        httpCode = HTTP_CODE_NOT_FOUND;
      } else {
        this.setProductionCacheHeaders(res);
      }
      res.redirect(httpCode, `${publicHost}/${uriFromCache.uri}`);
      return;
    }

    const { uri, exists } = await media.getDocumentThumbnailUri(safeId);

    if (!exists && fallbackUrl) {
      res.setHeader('Cache-Control', `public, max-age=600`);
      res.redirect(
        HTTP_CODE_FOUND,
        `${fallbackUrl}${withoutTenant(req, tenant)}`
      );
      return;
    }

    const url = `${publicHost}/${uri}`;

    if (!exists) {
      res.setHeader('Cache-Control', `public, max-age=600`);
      res.redirect(HTTP_CODE_NOT_FOUND, url);
      await links.set(
        cacheKey,
        variant,
        { uri, exists: false },
        MISSING_LINK_TTL
      );
      return;
    }

    await this.checkPublicHost(publicHost, url);
    await links.set(cacheKey, variant, { uri, exists: true });
    this.setProductionCacheHeaders(res);
    res.redirect(HTTP_CODE_FOUND, url);
  }

  @Get('document/:documentId/:filename')
  async getDocumentWithFilename(
    @Res() res: NodeResponse,
    @Param('tenant') tenant: string,
    @Req() req: NodeRequest,
    @Param('documentId') documentId: string
  ) {
    return this.getDocument(res, tenant, req, documentId);
  }

  @Get('document/:documentId')
  async getDocument(
    @Res() res: NodeResponse,
    @Param('tenant') tenant: string,
    @Req() req: NodeRequest,
    @Param('documentId') documentId: string
  ) {
    const { media, links, publicHost, fallbackUrl } = this.tenants.get(tenant);
    const safeId = sanitizeId(documentId);
    const cacheKey = `document:${safeId}`;
    const variant = 'file';

    const uriFromCache = await links.get(cacheKey, variant);

    if (uriFromCache) {
      if (!uriFromCache.exists && fallbackUrl) {
        res.setHeader('Cache-Control', `public, max-age=600`);
        res.redirect(
          HTTP_CODE_FOUND,
          `${fallbackUrl}${withoutTenant(req, tenant)}`
        );
        return;
      }
      let httpCode = HTTP_CODE_FOUND;
      if (!uriFromCache.exists) {
        res.setHeader('Cache-Control', `public, max-age=600`);
        httpCode = HTTP_CODE_NOT_FOUND;
      } else {
        this.setProductionCacheHeaders(res);
      }
      res.redirect(httpCode, `${publicHost}/${uriFromCache.uri}`);
      return;
    }

    const { uri, exists } = await media.getDocumentUri(safeId);

    if (!exists && fallbackUrl) {
      res.setHeader('Cache-Control', `public, max-age=600`);
      res.redirect(
        HTTP_CODE_FOUND,
        `${fallbackUrl}${withoutTenant(req, tenant)}`
      );
      return;
    }

    const url = `${publicHost}/${uri}`;

    if (!exists) {
      res.setHeader('Cache-Control', `public, max-age=600`);
      res.redirect(HTTP_CODE_NOT_FOUND, url);
      await links.set(
        cacheKey,
        variant,
        { uri, exists: false },
        MISSING_LINK_TTL
      );
      return;
    }

    await this.checkPublicHost(publicHost, url);
    await links.set(cacheKey, variant, { uri, exists: true });
    this.setProductionCacheHeaders(res);
    res.redirect(HTTP_CODE_FOUND, url);
  }

  @Get('video/:videoId/poster')
  async getVideoPoster(
    @Res() res: NodeResponse,
    @Param('tenant') tenant: string,
    @Param('videoId') videoId: string
  ) {
    const { media, publicHost } = this.tenants.get(tenant);
    const { uri, exists } = await media.getVideoPosterUri(sanitizeId(videoId));

    if (!exists) {
      res.setHeader('Cache-Control', `public, max-age=600`);
      res.sendStatus(HTTP_CODE_NOT_FOUND);
      return;
    }

    this.setProductionCacheHeaders(res);
    res.redirect(HTTP_CODE_FOUND, `${publicHost}/${uri}`);
  }

  @Get('video/:videoId/:filename')
  async getVideoWithFilename(
    @Res() res: NodeResponse,
    @Param('tenant') tenant: string,
    @Req() req: NodeRequest,
    @Param('videoId') videoId: string
  ) {
    return this.getVideo(res, tenant, req, videoId);
  }

  @Get('video/:videoId')
  async getVideo(
    @Res() res: NodeResponse,
    @Param('tenant') tenant: string,
    @Req() req: NodeRequest,
    @Param('videoId') videoId: string
  ) {
    const { media, links, publicHost, fallbackUrl } = this.tenants.get(tenant);
    const safeId = sanitizeId(videoId);
    const cacheKey = `video:${safeId}`;
    const variant = 'file';

    const uriFromCache = await links.get(cacheKey, variant);

    if (uriFromCache) {
      if (!uriFromCache.exists && fallbackUrl) {
        res.setHeader('Cache-Control', `public, max-age=600`);
        res.redirect(
          HTTP_CODE_FOUND,
          `${fallbackUrl}${withoutTenant(req, tenant)}`
        );
        return;
      }
      let httpCode = HTTP_CODE_FOUND;
      if (!uriFromCache.exists) {
        res.setHeader('Cache-Control', `public, max-age=600`);
        httpCode = HTTP_CODE_NOT_FOUND;
      } else {
        this.setProductionCacheHeaders(res);
      }
      res.redirect(httpCode, `${publicHost}/${uriFromCache.uri}`);
      return;
    }

    const { uri, exists } = await media.getVideoUri(safeId);

    if (!exists && fallbackUrl) {
      res.setHeader('Cache-Control', `public, max-age=600`);
      res.redirect(
        HTTP_CODE_FOUND,
        `${fallbackUrl}${withoutTenant(req, tenant)}`
      );
      return;
    }

    const url = `${publicHost}/${uri}`;

    if (!exists) {
      res.setHeader('Cache-Control', `public, max-age=600`);
      res.redirect(HTTP_CODE_NOT_FOUND, url);
      await links.set(
        cacheKey,
        variant,
        { uri, exists: false },
        MISSING_LINK_TTL
      );
      return;
    }

    await this.checkPublicHost(publicHost, url);
    await links.set(cacheKey, variant, { uri, exists: true });
    this.setProductionCacheHeaders(res);
    res.redirect(HTTP_CODE_FOUND, url);
  }

  @Get('audio/:audioId/:filename')
  async getAudioWithFilename(
    @Res() res: NodeResponse,
    @Param('tenant') tenant: string,
    @Req() req: NodeRequest,
    @Param('audioId') audioId: string
  ) {
    return this.getAudio(res, tenant, req, audioId);
  }

  @Get('audio/:audioId')
  async getAudio(
    @Res() res: NodeResponse,
    @Param('tenant') tenant: string,
    @Req() req: NodeRequest,
    @Param('audioId') audioId: string
  ) {
    const { media, links, publicHost, fallbackUrl } = this.tenants.get(tenant);
    const safeId = sanitizeId(audioId);
    const cacheKey = `audio:${safeId}`;
    const variant = 'file';

    const uriFromCache = await links.get(cacheKey, variant);

    if (uriFromCache) {
      if (!uriFromCache.exists && fallbackUrl) {
        res.setHeader('Cache-Control', `public, max-age=600`);
        res.redirect(
          HTTP_CODE_FOUND,
          `${fallbackUrl}${withoutTenant(req, tenant)}`
        );
        return;
      }
      let httpCode = HTTP_CODE_FOUND;
      if (!uriFromCache.exists) {
        res.setHeader('Cache-Control', `public, max-age=600`);
        httpCode = HTTP_CODE_NOT_FOUND;
      } else {
        this.setProductionCacheHeaders(res);
      }
      res.redirect(httpCode, `${publicHost}/${uriFromCache.uri}`);
      return;
    }

    const { uri, exists } = await media.getAudioUri(safeId);

    if (!exists && fallbackUrl) {
      res.setHeader('Cache-Control', `public, max-age=600`);
      res.redirect(
        HTTP_CODE_FOUND,
        `${fallbackUrl}${withoutTenant(req, tenant)}`
      );
      return;
    }

    const url = `${publicHost}/${uri}`;

    if (!exists) {
      res.setHeader('Cache-Control', `public, max-age=600`);
      res.redirect(HTTP_CODE_NOT_FOUND, url);
      await links.set(
        cacheKey,
        variant,
        { uri, exists: false },
        MISSING_LINK_TTL
      );
      return;
    }

    await this.checkPublicHost(publicHost, url);
    await links.set(cacheKey, variant, { uri, exists: true });
    this.setProductionCacheHeaders(res);
    res.redirect(HTTP_CODE_FOUND, url);
  }

  @UseGuards(JwtAuthGuard)
  @Delete('document/:documentId')
  async deleteDocument(
    @Res() res: NodeResponse,
    @Param('tenant') tenant: string,
    @Param('documentId') documentId: string
  ) {
    const { media, links } = this.tenants.get(tenant);
    await media.deleteDocument(sanitizeId(documentId));
    await links.forget(`document:${sanitizeId(documentId)}`);

    return res.sendStatus(204);
  }
}
