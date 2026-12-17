import {
  ArgsType,
  Field,
  InputType,
  ObjectType,
  registerEnumType,
} from '@nestjs/graphql';
import { PaymentState } from '@prisma/client';
import { GraphQLSlug } from '@wepublish/utils/api';
import { HasPaymentMethod } from './payment-method/has-payment-method/has-payment-method.model';

registerEnumType(PaymentState, {
  name: 'PaymentState',
  valuesMap: {
    requiresUserAction: {
      description:
        'The payer has to do something, for example confirm it in the bank app.',
    },
    processing: { description: 'The provider is still working on it.' },
    chargeback: {
      description:
        'The payer had the money returned; this ends the subscription.',
    },
  },
});

@ObjectType({ implements: () => [HasPaymentMethod] })
export class Payment extends HasPaymentMethod {
  @Field()
  id!: string;

  @Field()
  createdAt!: Date;

  @Field()
  modifiedAt!: Date;

  @Field()
  intentSecret!: string;

  @Field(() => PaymentState)
  state!: PaymentState;
}

@InputType()
export class PaymentFromInvoiceInput {
  @Field()
  invoiceID!: string;

  @Field({ nullable: true })
  paymentMethodID?: string;

  @Field(() => GraphQLSlug, { nullable: true })
  paymentMethodSlug?: string;

  @Field({ nullable: true })
  successURL?: string;

  @Field({ nullable: true })
  failureURL?: string;
}

@ArgsType()
export class PaymentFromSubscriptionArgs {
  @Field({ nullable: true })
  subscriptionId?: string;

  @Field({ nullable: true })
  successURL?: string;

  @Field({ nullable: true })
  failureURL?: string;
}

@InputType()
export class PaymentProviderCustomerInput {
  @Field()
  userId!: string;

  @Field({
    description: `The provider's id for the user, e.g. the bexio contact id.`,
  })
  customerId!: string;
}

@ArgsType()
export class SetPaymentProviderCustomersArgs {
  @Field()
  paymentProviderId!: string;

  @Field(() => [PaymentProviderCustomerInput])
  customers!: PaymentProviderCustomerInput[];
}
