import { NotFoundException } from '@nestjs/common';
import { VideoService } from './video.service';
import { VideoUploadService } from './video-upload.service';

describe('VideoService', () => {
  const setup = (existing: { id: string } | null = { id: 'video-1' }) => {
    const prisma = {
      video: {
        findUnique: vi.fn().mockResolvedValue(existing),
        update: vi.fn().mockResolvedValue({ id: 'video-1' }),
        delete: vi.fn().mockResolvedValue({ id: 'video-1' }),
      },
    };
    const mediaAdapter = { deleteVideo: vi.fn().mockResolvedValue(true) };
    const upload = new VideoUploadService(prisma as any, mediaAdapter as any);
    const service = new VideoService(prisma as any, upload);

    return { service, prisma, mediaAdapter };
  };

  describe('deleteVideo', () => {
    it('refuses an unknown id before it touches the file or the row', async () => {
      const { service, prisma, mediaAdapter } = setup(null);

      const result = service.deleteVideo('missing');

      await expect(result).rejects.toThrow(NotFoundException);
      await expect(result).rejects.toThrow(
        'Video with id missing was not found. Use the videos query to look up the id.'
      );
      expect(mediaAdapter.deleteVideo).not.toHaveBeenCalled();
      expect(prisma.video.delete).not.toHaveBeenCalled();
    });

    it('looks the row up, then removes the file, then the row', async () => {
      const { service, prisma, mediaAdapter } = setup();

      await expect(service.deleteVideo('video-1')).resolves.toBe('video-1');

      expect(prisma.video.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: 'video-1' } })
      );
      expect(mediaAdapter.deleteVideo).toHaveBeenCalledWith('video-1');
      expect(prisma.video.delete).toHaveBeenCalledWith({
        where: { id: 'video-1' },
      });
      expect(prisma.video.findUnique.mock.invocationCallOrder[0]).toBeLessThan(
        mediaAdapter.deleteVideo.mock.invocationCallOrder[0]
      );
      expect(mediaAdapter.deleteVideo.mock.invocationCallOrder[0]).toBeLessThan(
        prisma.video.delete.mock.invocationCallOrder[0]
      );
    });

    it('keeps the row when the file could not be removed, so the delete can be retried', async () => {
      const { service, prisma, mediaAdapter } = setup();
      mediaAdapter.deleteVideo.mockRejectedValue(new Error('media down'));

      await expect(service.deleteVideo('video-1')).rejects.toThrow(
        'media down'
      );

      expect(prisma.video.delete).not.toHaveBeenCalled();
    });
  });

  describe('updateVideo', () => {
    it('refuses an unknown id before Prisma would throw', async () => {
      const { service, prisma } = setup(null);

      const result = service.updateVideo({ id: 'missing', title: 'New' });

      await expect(result).rejects.toThrow(NotFoundException);
      await expect(result).rejects.toThrow(
        'Video with id missing was not found. Use the videos query to look up the id.'
      );
      expect(prisma.video.update).not.toHaveBeenCalled();
    });

    it('changes only the fields that were sent', async () => {
      const { service, prisma } = setup();

      await expect(
        service.updateVideo({ id: 'video-1', title: 'New' })
      ).resolves.toEqual({ id: 'video-1' });

      expect(prisma.video.update).toHaveBeenCalledWith({
        where: { id: 'video-1' },
        data: { title: 'New' },
      });
    });
  });
});
