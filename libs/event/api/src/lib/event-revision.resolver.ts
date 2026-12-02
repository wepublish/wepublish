import { forwardRef, Inject } from '@nestjs/common';
import { Args, Context, Parent, ResolveField, Resolver } from '@nestjs/graphql';
import { EventImage as PEventImage } from '@prisma/client';
import { CurrentUser, UserSession } from '@wepublish/authentication/api';
import { BlockContent, BlockTreeLoader } from '@wepublish/block-content/api';
import { Image, ImageDataloaderService } from '@wepublish/image/api';
import { CanGetEvent } from '@wepublish/permissions';
import { hasPermission, permissionsOf } from '@wepublish/permissions/api';
import {
  limitAnswerCache,
  skipAnswerCache,
} from '@wepublish/public-content-cache/api';
import { EventRevisionImagesDataloader } from './event-details.dataloader';
import { EventImage, EventRevision } from './event.model';

@Resolver(() => EventRevision)
export class EventRevisionResolver {
  constructor(
    @Inject(forwardRef(() => BlockTreeLoader))
    private blockTreeLoader: BlockTreeLoader,
    private revisionImages: EventRevisionImagesDataloader
  ) {}

  @ResolveField(() => [BlockContent])
  async blocks(
    @Parent() revision: EventRevision,
    @Args('onlyDisplayed', {
      type: () => Boolean,
      defaultValue: true,
      description:
        'Omits blocks that should be hidden. Only users who can read events may pass `false`, everyone else gets the displayed blocks.',
    })
    onlyDisplayed: boolean,
    @Context() context: object,
    @CurrentUser() user: UserSession | undefined
  ) {
    const blocks = (revision.blocks ?? []) as Array<typeof BlockContent>;

    if (!onlyDisplayed) {
      skipAnswerCache(context);
    }

    const changeAt = await this.blockTreeLoader.nextChange(blocks);

    if (changeAt) {
      limitAnswerCache(context, changeAt);
    }

    return this.blockTreeLoader.loadBlocks(blocks, {
      onlyDisplayed:
        onlyDisplayed || !hasPermission(CanGetEvent, permissionsOf(user)),
    });
  }

  @ResolveField(() => [EventImage])
  async images(@Parent() revision: EventRevision) {
    return (await this.revisionImages.load(revision.id)) ?? [];
  }
}

@Resolver(() => EventImage)
export class EventImageResolver {
  constructor(private imageDataloader: ImageDataloaderService) {}

  @ResolveField(() => Image, { nullable: true })
  image(@Parent() { imageId }: PEventImage) {
    return this.imageDataloader.load(imageId);
  }
}
