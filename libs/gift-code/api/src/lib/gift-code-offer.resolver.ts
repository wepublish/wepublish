import { NotFoundException } from '@nestjs/common';
import {
  Args,
  Mutation,
  Parent,
  Query,
  ResolveField,
  Resolver,
} from '@nestjs/graphql';
import { GiftCodeOffer as PGiftCodeOffer } from '@prisma/client';
import { Feature } from '@wepublish/features/api';
import { Page, PageDataloaderService } from '@wepublish/page/api';
import { PaymentMethod, PaymentMethodDataloader } from '@wepublish/payment/api';
import {
  CanDeleteGiftCodes,
  CanGetGiftCodes,
  CanUpdateGiftCodes,
} from '@wepublish/permissions';
import { Permissions } from '@wepublish/permissions/api';
import { GiftCodeOfferDataloader } from './gift-code-offer.dataloader';
import {
  CreateGiftCodeOfferInput,
  GiftCodeOffer,
  GiftCodeOfferListArgs,
  PaginatedGiftCodeOffers,
  UpdateGiftCodeOfferInput,
} from './gift-code-offer.model';
import { GiftCodeOfferService } from './gift-code-offer.service';

@Feature('gift-codes')
@Resolver(() => GiftCodeOffer)
export class GiftCodeOfferResolver {
  constructor(
    private offerService: GiftCodeOfferService,
    private dataloader: GiftCodeOfferDataloader,
    private paymentMethodDataloader: PaymentMethodDataloader,
    private pageDataloader: PageDataloaderService
  ) {}

  @Permissions(CanGetGiftCodes, CanUpdateGiftCodes, CanDeleteGiftCodes)
  @Query(() => PaginatedGiftCodeOffers, {
    description: 'Returns a list of gift code offers.',
  })
  public giftCodeOffers(@Args() args: GiftCodeOfferListArgs) {
    return this.offerService.getOffers(args);
  }

  @Permissions(CanGetGiftCodes, CanUpdateGiftCodes, CanDeleteGiftCodes)
  @Query(() => GiftCodeOffer, { description: 'Returns a gift code offer.' })
  public async giftCodeOffer(@Args('id') id: string) {
    const offer = await this.dataloader.load(id);

    if (!offer) {
      throw new NotFoundException(`Gift code offer ${id} was not found.`);
    }

    return offer;
  }

  @Permissions(CanUpdateGiftCodes)
  @Mutation(() => GiftCodeOffer, {
    description:
      'Creates a gift code offer: readers buy a code that starts a subscription of the member plan. There is one offer per member plan; a second offer for the same plan is refused, update that offer instead.',
  })
  public createGiftCodeOffer(@Args() input: CreateGiftCodeOfferInput) {
    return this.offerService.createOffer(input);
  }

  @Permissions(CanUpdateGiftCodes)
  @Mutation(() => GiftCodeOffer, {
    description:
      'Updates a gift code offer. Left-out fields keep their value. paymentMethodIds replaces the whole list, so send every method to keep. null clears description, imageID, redemptionWindowMonths (new codes never expire), the three mail templates, successPageId and failPageId, and renewalPaymentMethodId only with autoRenew false; null for any other field is refused. autoRenew false clears renewalPaymentMethodId by itself. There is one offer per member plan, so moving the offer to a plan that has one is refused. Codes that already exist keep the plan, periodicity, redemption window and renewal they were created with.',
  })
  public updateGiftCodeOffer(@Args() input: UpdateGiftCodeOfferInput) {
    return this.offerService.updateOffer(input);
  }

  @Permissions(CanDeleteGiftCodes)
  @Mutation(() => GiftCodeOffer, {
    description:
      'Deletes a gift code offer without any gift codes. Any code blocks it, canceled codes and codes created without a purchase included; deactivate such an offer instead with updateGiftCodeOffer(active: false).',
  })
  public deleteGiftCodeOffer(@Args('id') id: string) {
    return this.offerService.deleteOffer(id);
  }

  @ResolveField(() => [PaymentMethod], {
    description: 'The payment methods a buyer can use for this offer.',
  })
  public paymentMethods(@Parent() offer: PGiftCodeOffer) {
    return this.offerService.getPaymentMethods(offer.id);
  }

  @ResolveField(() => [String], {
    description: 'The payment methods configured on this offer.',
  })
  public paymentMethodIds(@Parent() offer: PGiftCodeOffer) {
    return this.offerService.getPaymentMethodIds(offer.id);
  }

  @ResolveField(() => PaymentMethod, {
    nullable: true,
    description:
      'The payment method of subscriptions that renew automatically.',
  })
  public async renewalPaymentMethod(@Parent() offer: PGiftCodeOffer) {
    if (!offer.renewalPaymentMethodId) {
      return null;
    }

    return this.paymentMethodDataloader.load(offer.renewalPaymentMethodId);
  }

  @ResolveField(() => Page, { nullable: true })
  public async successPage(@Parent() offer: PGiftCodeOffer) {
    return offer.successPageId ?
        this.pageDataloader.load(offer.successPageId)
      : null;
  }

  @ResolveField(() => Page, { nullable: true })
  public async failPage(@Parent() offer: PGiftCodeOffer) {
    return offer.failPageId ? this.pageDataloader.load(offer.failPageId) : null;
  }
}
