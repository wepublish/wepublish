import {
  Field,
  ObjectType,
  ArgsType,
  registerEnumType,
  PartialType,
  PickType,
  OmitType,
  InputType,
} from '@nestjs/graphql';

import {
  PaymentProviderType,
  PayrexxPSP,
  PayrexxPM,
  StripePaymentMethod,
  MolliePaymentMethod,
} from '@prisma/client';
import { SettingProvider } from './integration.model';

registerEnumType(PaymentProviderType, { name: 'PaymentProviderType' });
registerEnumType(PayrexxPSP, { name: 'PayrexxPSP' });
registerEnumType(PayrexxPM, { name: 'PayrexxPM' });
registerEnumType(StripePaymentMethod, { name: 'StripePaymentMethod' });
registerEnumType(MolliePaymentMethod, { name: 'PaymentMethodMollie' });

@ObjectType({
  implements: () => [SettingProvider],
})
export class SettingPaymentProvider extends SettingProvider {
  @Field(type => PaymentProviderType)
  type!: PaymentProviderType;

  @Field(type => Date, { nullable: true })
  deletedAt?: Date | null;

  @Field(type => Boolean, { nullable: true })
  offSessionPayments?: boolean;

  /** hide sensitive fields
  @Field({ nullable: true })
  webhookEndpointSecret?: string;

 @Field({ nullable: true })
  apiKey?: string;
 **/

  @Field(() => [StripePaymentMethod], { nullable: true })
  stripe_methods?: StripePaymentMethod[];

  @Field(() => [PayrexxPSP], { nullable: true })
  payrexx_psp?: PayrexxPSP[];

  @Field(() => [PayrexxPM], { nullable: true })
  payrexx_pm?: PayrexxPM[];

  @Field(() => [MolliePaymentMethod], { nullable: true })
  mollie_methods?: MolliePaymentMethod[];

  @Field({ nullable: true })
  payrexx_instancename?: string;

  @Field({ nullable: true })
  payrexx_vatrate?: string;

  // Simulated provider: renewals (charges of a stored customer) come back declined.
  @Field(type => Boolean, { nullable: true })
  simulated_declineRenewals?: boolean;

  @Field(type => Number, { nullable: true })
  bexio_userId?: number;

  @Field(type => Number, { nullable: true })
  bexio_countryId?: number;

  @Field({ nullable: true })
  bexio_invoiceTemplateNewMembership?: string;

  @Field({ nullable: true })
  bexio_invoiceTemplateRenewalMembership?: string;

  // Takes the place of both for a contact outside `bexio_countryId`.
  @Field(type => String, { nullable: true })
  bexio_invoiceTemplateAbroad?: string | null;

  @Field(type => Number, { nullable: true })
  bexio_unitId?: number;

  @Field(type => Number, { nullable: true })
  bexio_taxId?: number;

  @Field(type => Number, { nullable: true })
  bexio_accountId?: number;

  @Field({ nullable: true })
  bexio_invoiceTitleNewMembership?: string;

  @Field({ nullable: true })
  bexio_invoiceTitleRenewalMembership?: string;

  @Field({ nullable: true })
  bexio_invoiceMailSubjectNewMembership?: string;

  @Field({ nullable: true })
  bexio_invoiceMailBodyNewMembership?: string;

  @Field({ nullable: true })
  bexio_invoiceMailSubjectRenewalMembership?: string;

  @Field({ nullable: true })
  bexio_invoiceMailBodyRenewalMembership?: string;

  @Field(type => Boolean, { nullable: true })
  bexio_markInvoiceAsOpen?: boolean;

  // Test instances only: invoice mails to its domain go to this address.
  @Field(type => String, { nullable: true })
  bexio_testMailbox?: string | null;

  // We.Publish, not bexio, delivers the renewal invoice pdf to every reader.
  @Field(type => Boolean, { nullable: true })
  bexio_invoiceMailByWePublish?: boolean;

  // Nightly push of reader data to bexio contacts, and how the last run went.
  @Field(type => Boolean, { nullable: true })
  bexio_contactSync?: boolean;

  @Field(type => Date, { nullable: true })
  bexio_contactSyncAt?: Date | null;

  @Field(type => String, { nullable: true })
  bexio_contactSyncError?: string | null;

  @Field({ nullable: true })
  mollie_apiBaseUrl?: string;
}

@InputType()
export class SettingPaymentProviderFilter extends PartialType(
  PickType(SettingPaymentProvider, ['id', 'type', 'name'] as const, InputType),
  InputType
) {}

@ArgsType()
export class CreateSettingPaymentProviderInput extends OmitType(
  SettingPaymentProvider,
  [
    'id',
    'type',
    'deletedAt',
    'createdAt',
    'lastLoadedAt',
    'modifiedAt',
    // written by the nightly sync, not by the editor
    'bexio_contactSyncAt',
    'bexio_contactSyncError',
  ] as const,
  ArgsType
) {
  @Field()
  id!: string;

  @Field(type => PaymentProviderType)
  type!: PaymentProviderType;

  @Field({ nullable: true })
  webhookEndpointSecret?: string;

  @Field({ nullable: true })
  apiKey?: string;
}

@ArgsType()
export class UpdateSettingPaymentProviderInput extends PartialType(
  OmitType(CreateSettingPaymentProviderInput, ['type'] as const, ArgsType),
  ArgsType
) {}
