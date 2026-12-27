import { Test } from '@nestjs/testing';
import {
  GraphQLSchemaBuilderModule,
  GraphQLSchemaFactory,
} from '@nestjs/graphql';
import {
  GraphQLEnumType,
  GraphQLInputObjectType,
  GraphQLSchema,
} from 'graphql';
import { BannerResolver } from './banner.resolver';

describe('banner schema', () => {
  let schema: GraphQLSchema;

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [GraphQLSchemaBuilderModule],
    }).compile();

    schema = await module.get(GraphQLSchemaFactory).create([BannerResolver]);
  });

  const updateInputFields = () =>
    (schema.getType('UpdateBannerInput') as GraphQLInputObjectType).getFields();

  it('keeps the fields, types and order of UpdateBannerInput', () => {
    const fields = Object.values(updateInputFields()).map(
      field => `${field.name}: ${field.type}`
    );

    expect(fields).toEqual([
      'id: String!',
      'title: String!',
      'text: String!',
      'cta: String',
      'html: String',
      'embedUrl: String',
      'active: Boolean!',
      'collapsible: Boolean!',
      'delay: Int!',
      'hideForMinutes: Int!',
      'showOnArticles: Boolean!',
      'imageId: String',
      'showForLoginStatus: LoginStatus!',
      'actions: [CreateBannerActionInput!]',
      'showOnPages: [PageModelInput!]',
    ]);
  });

  it('says on updateBanner what happens to left-out fields', () => {
    const updateBanner = schema.getMutationType()!.getFields()['updateBanner'];

    expect(updateBanner.description).toMatch(/left out/i);
    expect(updateBanner.description).toContain('imageId');
  });

  it.each(['cta', 'html', 'embedUrl', 'imageId', 'actions', 'showOnPages'])(
    'says what happens when %s is left out',
    name => {
      expect(updateInputFields()[name].description).toMatch(/left out/i);
    }
  );

  it('describes every LoginStatus value', () => {
    const loginStatus = schema.getType('LoginStatus') as GraphQLEnumType;

    expect(loginStatus.getValues().filter(value => !value.description)).toEqual(
      []
    );
    expect(loginStatus.getValue('UNSUBSCRIBED')!.description).toMatch(
      /logged out/i
    );
  });
});
