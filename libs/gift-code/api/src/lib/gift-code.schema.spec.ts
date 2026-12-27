import { Test } from '@nestjs/testing';
import {
  GraphQLSchemaBuilderModule,
  GraphQLSchemaFactory,
} from '@nestjs/graphql';
import {
  GraphQLEnumType,
  GraphQLInputObjectType,
  GraphQLObjectType,
  GraphQLSchema,
} from 'graphql';
import { GiftCodeOfferResolver } from './gift-code-offer.resolver';
import { GiftCodeResolver } from './gift-code.resolver';

describe('gift code schema', () => {
  let schema: GraphQLSchema;

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [GraphQLSchemaBuilderModule],
    }).compile();

    schema = await module
      .get(GraphQLSchemaFactory)
      .create([GiftCodeOfferResolver, GiftCodeResolver]);
  });

  const mutation = (name: string) =>
    schema.getMutationType()!.getFields()[name];

  const argument = (field: string, name: string) =>
    mutation(field).args.find(arg => arg.name === name)!;

  const enumValues = (name: string) =>
    (schema.getType(name) as GraphQLEnumType).getValues();

  it('says on createGiftCodeOffer that a member plan has one offer', () => {
    expect(mutation('createGiftCodeOffer').description).toMatch(
      /one offer per member plan/i
    );
  });

  it('says on updateGiftCodeOffer what left-out fields, paymentMethodIds and null do', () => {
    const { description } = mutation('updateGiftCodeOffer');

    expect(description).toMatch(/left-out fields keep their value/i);
    expect(description).toMatch(/paymentMethodIds replaces the whole list/i);
    expect(description).toMatch(/null for any other field is refused/i);
    expect(description).toMatch(/one offer per member plan/i);
  });

  it('says on updateGiftCodeOffer that renewalPaymentMethodId is only null with autoRenew false, and that only new codes never expire', () => {
    const { description } = mutation('updateGiftCodeOffer');

    expect(description).toMatch(
      /renewalPaymentMethodId only with autoRenew false/
    );
    expect(description).toMatch(/new codes never expire/);
  });

  it('says on GiftCodeStatus.canceled what each cancellationReason means', () => {
    const { description } = enumValues('GiftCodeStatus').find(
      value => value.name === 'canceled'
    )!;

    expect(description).not.toMatch(/^Canceled by an admin/);
    expect(description).toMatch(/manual \(an admin canceled it\)/);
    expect(description).toMatch(
      /invoiceCanceled \(its order was canceled or not paid within 14 days\)/
    );
    expect(description).toMatch(/chargeback \(the payment was charged back\)/);
  });

  it('says on deleteGiftCodeOffer that any gift code blocks it, and what to do instead', () => {
    const { description } = mutation('deleteGiftCodeOffer');

    expect(description).not.toMatch(/sold/i);
    expect(description).toMatch(/canceled/i);
    expect(description).toMatch(/active: false/);
  });

  it('says on createGiftCodes where the codes can be read', () => {
    expect(mutation('createGiftCodes').description).toMatch(
      /only visible in the editor/i
    );
  });

  it('describes the redemption window of an offer, its unit and null', () => {
    const offer = schema.getType('GiftCodeOffer') as GraphQLObjectType;
    const { description } = offer.getFields()['redemptionWindowMonths'];

    expect(description).toMatch(/months/i);
    expect(description).toMatch(/null/i);
    expect(
      argument('updateGiftCodeOffer', 'redemptionWindowMonths').description
    ).toBe(description);
  });

  it.each(['GiftCodeSource', 'GiftCodeStatus'])(
    'describes every %s value',
    name => {
      expect(
        enumValues(name)
          .filter(value => !value.description)
          .map(value => value.name)
      ).toEqual([]);
    }
  );

  it('says how the offer name filter matches', () => {
    const filter = schema.getType(
      'GiftCodeOfferFilter'
    ) as GraphQLInputObjectType;

    expect(filter.getFields()['name'].description).toMatch(/case-insensitive/i);
  });

  it.each([
    'paymentMethodIds',
    'allowDiscountCodes',
    'autoRenew',
    'renewalPaymentMethodId',
    'issueBeforePayment',
    'redeemBeforePayment',
  ])(
    'describes the %s argument of createGiftCodeOffer and updateGiftCodeOffer',
    name => {
      expect(argument('createGiftCodeOffer', name).description).toBeTruthy();
      expect(argument('updateGiftCodeOffer', name).description).toBeTruthy();
    }
  );

  it('says that paymentMethodIds replaces the list on update', () => {
    expect(
      argument('updateGiftCodeOffer', 'paymentMethodIds').description
    ).toMatch(/replaces/i);
  });
});
