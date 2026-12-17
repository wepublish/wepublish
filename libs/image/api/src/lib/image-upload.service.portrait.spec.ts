import { ImageUploadService } from './image-upload.service';

describe('uploadImage', () => {
  const upload = async (options?: { portrait?: boolean }) => {
    const create = vi.fn().mockResolvedValue({ id: 'i1' });
    const service = Object.assign(
      new ImageUploadService(
        { image: { create } } as any,
        { uploadImage: vi.fn().mockResolvedValue({ id: 'i1' }) } as any,
        { invalidateDraft: vi.fn() } as any
      ),
      { __DATALOADER__ImageDataloaderService: { prime: vi.fn() } }
    );

    await service.uploadImage({ file: {} } as any, options);

    return create.mock.calls[0][0].data;
  };

  it('remembers the photo of a reader as a portrait', async () => {
    expect((await upload({ portrait: true })).portrait).toEqual({ create: {} });
  });

  it('does not take other images for portraits', async () => {
    expect(await upload()).not.toHaveProperty('portrait');
  });
});
