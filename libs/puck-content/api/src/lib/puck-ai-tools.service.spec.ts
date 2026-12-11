import { CanCreateImage } from '@wepublish/permissions';

import { PuckAiToolsService } from './puck-ai-tools.service';

const image = {
  id: 'image-1',
  title: 'Limmat',
  description: 'The river',
  width: 1200,
  height: 800,
};

const setup = () => {
  const prisma = { image: { findMany: vi.fn(async () => [image]) } };
  const mediaAdapter = {
    getImageURL: vi.fn(async () => 'https://media.example.com/image-1'),
  };
  const download = vi.fn(async () => ({
    filename: 'photo.jpg',
    mimetype: 'image/jpeg',
    arrayBuffer: new ArrayBuffer(8),
  }));
  const uploads = {
    uploadImageFromArrayBuffer: vi.fn(async () => ({
      ...image,
      id: 'image-2',
    })),
  };
  const service = new PuckAiToolsService(
    prisma as never,
    mediaAdapter as never,
    uploads as never,
    download
  );

  return { service, prisma, uploads, download };
};

const editor = {
  roles: [{ id: 'editor', permissionIDs: [CanCreateImage.id] }],
};
const reader = { roles: [{ id: 'reader', permissionIDs: [] }] };

describe('PuckAiToolsService', () => {
  it('finds images in the library by their title', async () => {
    const { service, prisma } = setup();

    const result = await service
      .toolsFor(reader)
      ['searchImages'].execute({ query: 'Limmat' });

    expect(prisma.image.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ take: 10 })
    );
    expect(result).toEqual([
      {
        id: 'image-1',
        title: 'Limmat',
        description: 'The river',
        width: 1200,
        height: 800,
        url: 'https://media.example.com/image-1',
      },
    ]);
  });

  it('only offers uploading to someone who may create images', () => {
    const { service } = setup();

    expect(service.toolsFor(reader)['uploadImageFromUrl']).toBeUndefined();
    expect(service.toolsFor(editor)['uploadImageFromUrl']).toBeDefined();
  });

  it('uploads an image from a public URL and hands back its id', async () => {
    const { service, uploads, download } = setup();

    const result = await service
      .toolsFor(editor)
      ['uploadImageFromUrl'].execute({
        url: 'https://images.example.com/photo.jpg',
        title: 'Photo',
      });

    expect(download).toHaveBeenCalledWith(
      'https://images.example.com/photo.jpg'
    );
    expect(uploads.uploadImageFromArrayBuffer).toHaveBeenCalledWith(
      expect.objectContaining({ mimetype: 'image/jpeg' }),
      expect.objectContaining({ title: 'Photo' })
    );
    expect(result).toEqual(
      expect.objectContaining({
        id: 'image-2',
        url: 'https://media.example.com/image-1',
      })
    );
  });

  it('passes on why an image could not be downloaded', async () => {
    const { service, uploads, download } = setup();

    download.mockRejectedValueOnce(new Error('not an image'));

    await expect(
      service
        .toolsFor(editor)
        ['uploadImageFromUrl'].execute({ url: 'https://example.com/page' })
    ).rejects.toThrow('not an image');
    expect(uploads.uploadImageFromArrayBuffer).not.toHaveBeenCalled();
  });
});
