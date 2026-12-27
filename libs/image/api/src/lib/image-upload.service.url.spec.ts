import { ImageUploadService } from './image-upload.service';

const fetched = {
  filename: 'dorfplatz.png',
  mimetype: 'image/png',
  arrayBuffer: new ArrayBuffer(8),
};
const fetchPublicImage = vi.hoisted(() => vi.fn());

vi.mock('./image-fetcher/fetch-public-image', () => ({ fetchPublicImage }));

describe('ImageUploadService.uploadImageFromUrl', () => {
  const setup = () => {
    const prisma = {
      image: { create: vi.fn().mockImplementation(({ data }) => data) },
    };
    const mediaAdapter = {
      uploadImageFromArrayBuffer: vi.fn().mockResolvedValue({
        id: 'i1',
        filename: 'dorfplatz.png',
        extension: '.png',
        width: 10,
      }),
    };
    const publicContentCache = {
      invalidateDraft: vi.fn().mockResolvedValue(undefined),
    };
    const service = new ImageUploadService(
      prisma as any,
      mediaAdapter as any,
      publicContentCache as any
    );
    Object.assign(service, {
      __DATALOADER__ImageDataloaderService: { prime: vi.fn() },
    });

    return { service, prisma, mediaAdapter, publicContentCache };
  };

  const input = {
    url: 'https://example.org/dorfplatz.png',
    title: 'Dorfplatz',
    source: 'Gemeinde',
    tags: ['dorf'],
    focalPointX: 0.5,
    focalPointY: 0.5,
  };

  it('puts the image of the link into the library, with what is known about it', async () => {
    fetchPublicImage.mockResolvedValue(fetched);
    const { service, mediaAdapter, publicContentCache } = setup();

    await expect(service.uploadImageFromUrl(input)).resolves.toEqual({
      id: 'i1',
      filename: 'dorfplatz.png',
      extension: '.png',
      width: 10,
      title: 'Dorfplatz',
      source: 'Gemeinde',
      tags: ['dorf'],
      focalPointX: 0.5,
      focalPointY: 0.5,
    });
    expect(fetchPublicImage).toHaveBeenCalledWith(input.url);
    await expect(
      mediaAdapter.uploadImageFromArrayBuffer.mock.calls[0][0]
    ).resolves.toBe(fetched);
    expect(publicContentCache.invalidateDraft).toHaveBeenCalledWith('images');
  });

  it('stores nothing if there is no image behind the link', async () => {
    fetchPublicImage.mockRejectedValue(new Error('There is no image'));
    const { service, prisma, mediaAdapter } = setup();

    await expect(service.uploadImageFromUrl(input)).rejects.toThrow(
      'There is no image'
    );
    expect(mediaAdapter.uploadImageFromArrayBuffer).not.toHaveBeenCalled();
    expect(prisma.image.create).not.toHaveBeenCalled();
  });
});
