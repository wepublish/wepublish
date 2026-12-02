import '@wepublish/block-content/api';
import { Test } from '@nestjs/testing';
import { BlockTreeLoader } from '@wepublish/block-content/api';
import { CanGetEvent } from '@wepublish/permissions';
import { ImageDataloaderService } from '@wepublish/image/api';
import { EventRevisionImagesDataloader } from './event-details.dataloader';
import {
  EventImageResolver,
  EventRevisionResolver,
} from './event-revision.resolver';

describe('EventRevisionResolver', () => {
  const setup = async () => {
    const blockTreeLoader = {
      loadBlocks: vi.fn(async (blocks: unknown[]) => blocks),
      nextChange: vi.fn(async () => null),
    };
    const images = { load: vi.fn(async () => [{ imageId: 'img-1' }]) };

    const module = await Test.createTestingModule({
      providers: [
        EventRevisionResolver,
        { provide: BlockTreeLoader, useValue: blockTreeLoader },
        { provide: EventRevisionImagesDataloader, useValue: images },
      ],
    }).compile();

    return {
      resolver: await module.resolve(EventRevisionResolver),
      blockTreeLoader,
      images,
    };
  };

  it('resolves its dependencies when block-content is loaded first, as at boot', async () => {
    const { resolver } = await setup();

    expect(resolver).toBeInstanceOf(EventRevisionResolver);
  });

  const editor = {
    type: 'user',
    roles: [{ permissionIDs: [CanGetEvent.id] }],
  } as any;

  it('gives visitors only the blocks that are displayed now', async () => {
    const { resolver, blockTreeLoader } = await setup();
    const blocks = [{ type: 'richText', richText: null }];

    await expect(
      resolver.blocks({ id: 'rev-1', blocks } as any, false, {}, undefined)
    ).resolves.toEqual(blocks);
    expect(blockTreeLoader.loadBlocks).toHaveBeenCalledWith(blocks, {
      onlyDisplayed: true,
    });
  });

  it('gives callers who can read events the hidden blocks too', async () => {
    const { resolver, blockTreeLoader } = await setup();
    const blocks = [{ type: 'richText', richText: null }];

    await resolver.blocks({ id: 'rev-1', blocks } as any, false, {}, editor);

    expect(blockTreeLoader.loadBlocks).toHaveBeenCalledWith(blocks, {
      onlyDisplayed: false,
    });
  });

  it('treats missing blocks as none', async () => {
    const { resolver, blockTreeLoader } = await setup();

    await resolver.blocks(
      { id: 'rev-1', blocks: null } as any,
      true,
      {},
      editor
    );

    expect(blockTreeLoader.loadBlocks).toHaveBeenCalledWith([], {
      onlyDisplayed: true,
    });
  });

  it('loads the images of the revision', async () => {
    const { resolver, images } = await setup();

    await expect(resolver.images({ id: 'rev-1' } as any)).resolves.toEqual([
      { imageId: 'img-1' },
    ]);
    expect(images.load).toHaveBeenCalledWith('rev-1');
  });
});

describe('EventImageResolver', () => {
  it('resolves the image through the image dataloader', async () => {
    const imageDataloader = { load: vi.fn(async (id: string) => ({ id })) };
    const module = await Test.createTestingModule({
      providers: [
        EventImageResolver,
        { provide: ImageDataloaderService, useValue: imageDataloader },
      ],
    }).compile();
    const resolver = await module.resolve(EventImageResolver);

    await expect(resolver.image({ imageId: 'img-1' } as any)).resolves.toEqual({
      id: 'img-1',
    });
  });
});
