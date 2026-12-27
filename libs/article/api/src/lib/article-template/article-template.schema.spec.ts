import { Test } from '@nestjs/testing';
import {
  GraphQLSchemaBuilderModule,
  GraphQLSchemaFactory,
} from '@nestjs/graphql';
import { GraphQLInputObjectType, GraphQLSchema } from 'graphql';
import {
  ArticleTemplateMetadataResolver,
  ArticleTemplateResolver,
} from './article-template.resolver';

describe('article template schema', () => {
  let schema: GraphQLSchema;

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [GraphQLSchemaBuilderModule],
    }).compile();

    schema = await module
      .get(GraphQLSchemaFactory)
      .create([ArticleTemplateResolver, ArticleTemplateMetadataResolver]);
  });

  it('says on articleTemplates what a new article takes from a template', () => {
    const { description } = schema.getQueryType()!.getFields()[
      'articleTemplates'
    ];

    expect(description).toMatch(/blockTemplate\.blocks.*metadata/);
    expect(description).toMatch(/new article/);
  });

  it('says how the name filter matches', () => {
    const { name } = (
      schema.getType('ArticleTemplateFilter') as GraphQLInputObjectType
    ).getFields();

    expect(name.description).toMatch(/part of the name/i);
  });
});
