import { rememberPortrait } from './portrait';

describe('rememberPortrait', () => {
  it('marks the image as the photo of a person, also when it already is one', async () => {
    const createMany = vi.fn();

    await rememberPortrait({ portrait: { createMany } } as never, 'image-1');

    expect(createMany).toHaveBeenCalledWith({
      data: [{ imageId: 'image-1' }],
      skipDuplicates: true,
    });
  });

  it.each([null, undefined, ''])(
    'does nothing when the person has no photo (%s)',
    async imageId => {
      const createMany = vi.fn();

      await rememberPortrait({ portrait: { createMany } } as never, imageId);

      expect(createMany).not.toHaveBeenCalled();
    }
  );
});
