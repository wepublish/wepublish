import {
  ArgsType,
  Field,
  Int,
  ObjectType,
  PartialType,
  PickType,
} from '@nestjs/graphql';
import { HasImageLc } from '@wepublish/image/api';
import { GraphQLSlug } from '@wepublish/utils/api';

@ObjectType()
export class PaymentProvider {
  @Field()
  id!: string;

  @Field(() => String, { nullable: true })
  name?: string | null;

  @Field({
    description:
      'Renewals are charged to the saved means of payment without the subscriber. Only then is there a charge that can fail, and with it the RENEWAL_FAILED message of a subscription flow.',
  })
  offSessionPayments!: boolean;
}

@ObjectType({
  implements: () => [HasImageLc],
})
export class PaymentMethod extends HasImageLc {
  @Field()
  id!: string;
  @Field()
  createdAt!: Date;
  @Field()
  modifiedAt!: Date;

  @Field()
  name!: string;

  @Field(() => GraphQLSlug)
  slug!: string;

  @Field()
  description!: string;

  @Field()
  paymentProviderID!: string;

  @Field()
  active!: boolean;

  @Field(() => Int, {
    description:
      'Days a subscription still counts as active after paidUntil, or after startsAt if never paid.',
  })
  gracePeriod!: number;

  @Field(() => PaymentProvider, { nullable: true })
  paymentProvider?: PaymentProvider;
}

@ArgsType()
export class CreatePaymentMethodInput extends PickType(
  PaymentMethod,
  [
    'name',
    'slug',
    'description',
    'paymentProviderID',
    'active',
    'gracePeriod',
    'imageId',
  ] as const,
  ArgsType
) {}

@ArgsType()
export class UpdatePaymentMethodInput extends PartialType(
  CreatePaymentMethodInput,
  ArgsType
) {
  @Field()
  id!: string;
}
