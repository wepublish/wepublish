import { NotFoundException } from '@nestjs/common';
import { AudioService } from './audio.service';
import { AudioUploadService } from './audio-upload.service';

describe('AudioService', () => {
  const setup = (existing: { id: string } | null = { id: 'audio-1' }) => {
    const prisma = {
      audio: {
        findUnique: vi.fn().mockResolvedValue(existing),
        update: vi.fn().mockResolvedValue({ id: 'audio-1' }),
        delete: vi.fn().mockResolvedValue({ id: 'audio-1' }),
      },
    };
    const mediaAdapter = { deleteAudio: vi.fn().mockResolvedValue(true) };
    const upload = new AudioUploadService(prisma as any, mediaAdapter as any);
    const service = new AudioService(prisma as any, upload);

    return { service, prisma, mediaAdapter };
  };

  describe('deleteAudio', () => {
    it('refuses an unknown id before it touches the file or the row', async () => {
      const { service, prisma, mediaAdapter } = setup(null);

      const result = service.deleteAudio('missing');

      await expect(result).rejects.toThrow(NotFoundException);
      await expect(result).rejects.toThrow(
        'Audio with id missing was not found. Use the audios query to look up the id.'
      );
      expect(mediaAdapter.deleteAudio).not.toHaveBeenCalled();
      expect(prisma.audio.delete).not.toHaveBeenCalled();
    });

    it('looks the row up, then removes the file, then the row', async () => {
      const { service, prisma, mediaAdapter } = setup();

      await expect(service.deleteAudio('audio-1')).resolves.toBe('audio-1');

      expect(prisma.audio.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: 'audio-1' } })
      );
      expect(mediaAdapter.deleteAudio).toHaveBeenCalledWith('audio-1');
      expect(prisma.audio.delete).toHaveBeenCalledWith({
        where: { id: 'audio-1' },
      });
      expect(prisma.audio.findUnique.mock.invocationCallOrder[0]).toBeLessThan(
        mediaAdapter.deleteAudio.mock.invocationCallOrder[0]
      );
      expect(mediaAdapter.deleteAudio.mock.invocationCallOrder[0]).toBeLessThan(
        prisma.audio.delete.mock.invocationCallOrder[0]
      );
    });

    it('keeps the row when the file could not be removed, so the delete can be retried', async () => {
      const { service, prisma, mediaAdapter } = setup();
      mediaAdapter.deleteAudio.mockRejectedValue(new Error('media down'));

      await expect(service.deleteAudio('audio-1')).rejects.toThrow(
        'media down'
      );

      expect(prisma.audio.delete).not.toHaveBeenCalled();
    });
  });

  describe('updateAudio', () => {
    it('refuses an unknown id before Prisma would throw', async () => {
      const { service, prisma } = setup(null);

      const result = service.updateAudio({ id: 'missing', title: 'New' });

      await expect(result).rejects.toThrow(NotFoundException);
      await expect(result).rejects.toThrow(
        'Audio with id missing was not found. Use the audios query to look up the id.'
      );
      expect(prisma.audio.update).not.toHaveBeenCalled();
    });

    it('changes only the fields that were sent', async () => {
      const { service, prisma } = setup();

      await expect(
        service.updateAudio({ id: 'audio-1', title: 'New' })
      ).resolves.toEqual({ id: 'audio-1' });

      expect(prisma.audio.update).toHaveBeenCalledWith({
        where: { id: 'audio-1' },
        data: { title: 'New' },
      });
    });
  });
});
